const auth = require("../middlewares/auth.middleware");
const prisma = require("../config/db.config");
const ChatModel = require("../models/chat.model");
const ConversacionService = require("./conversacion.service");

const MAX_CONTENIDO = 2000;

/**
 * Envuelve un manejador de socket: cualquier error (permiso o BD) se informa al cliente
 * con el evento "error_chat" y por el callback de acknowledgement si lo envió,
 * en lugar de quedar como unhandledRejection.
 */
const seguro = (socket, evento, fn) => async (datos, ack) => {
  try {
    const r = await fn(datos);
    if (typeof ack === "function") ack({ ok: true, ...(r || {}) });
  } catch (err) {
    const message = err?.status ? err.message : "Error interno del chat";
    if (!err?.status) console.error(`[chat:${evento}]`, err);
    socket.emit("error_chat", { evento, message });
    if (typeof ack === "function") ack({ ok: false, message });
  }
};

module.exports = (io) => {
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("No autorizado"));
    try {
      const usuario = await auth.verificarToken(token);
      socket.userId = usuario.id;
      socket.usuario = usuario;
      next();
    } catch (err) {
      next(new Error(err?.status === 403 ? "Cuenta suspendida" : "Token inválido"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(`user:${socket.userId}`);

    // Solo un participante puede unirse a la sala y recibir el historial
    socket.on("unirse_conversacion", seguro(socket, "unirse_conversacion", async (conversacionId) => {
      const { mensajes, hayMas } = await ConversacionService.historial(socket.usuario, conversacionId, {});
      socket.join(conversacionId);
      socket.emit("historial_mensajes", mensajes, { conversacionId, hayMas });
      const r = await ChatModel.marcarLeidos(conversacionId, socket.userId);
      if (r.count) socket.to(conversacionId).emit("mensajes_leidos", { conversacionId, por: socket.userId });
    }));

    socket.on("salir_conversacion", (conversacionId) => {
      if (typeof conversacionId === "string" && conversacionId !== socket.id && !conversacionId.startsWith("user:"))
        socket.leave(conversacionId);
    });

    socket.on("cargar_mas", seguro(socket, "cargar_mas", async ({ conversacionId, antesDe } = {}) => {
      const r = await ConversacionService.historial(socket.usuario, conversacionId, { antesDe });
      socket.emit("mensajes_anteriores", { conversacionId, ...r });
      return r;
    }));

    socket.on("enviar_mensaje", seguro(socket, "enviar_mensaje", async ({ conversacionId, contenido } = {}) => {
      const texto = typeof contenido === "string" ? contenido.trim() : "";
      if (!texto) return;
      if (texto.length > MAX_CONTENIDO)
        throw { status: 400, message: `El mensaje no puede superar ${MAX_CONTENIDO} caracteres` };
      await ConversacionService.verificarParticipante(conversacionId, socket.usuario);

      const mensaje = await ChatModel.crearMensaje({ conversacionId, id_usuario: socket.userId, contenido: texto });
      io.to(conversacionId).emit("nuevo_mensaje", mensaje);

      // Notificar a los demás participantes
      const nombre = await ChatModel.findNombre(socket.userId);
      for (const id of await ChatModel.findParticipantes(conversacionId)) {
        if (id === socket.userId) continue;
        await prisma.notificaciones.create({
          data: { id_usuario: id, tipo: "mensaje_recibido", payload: { conversacionId, de: socket.userId, nombre } },
        });
        io.to(`user:${id}`).emit("nueva_notificacion", { tipo: "mensaje_recibido", conversacionId, nombre });
        io.to(`user:${id}`).emit("conversacion_actualizada", { conversacionId, mensaje });
      }
      return { mensaje };
    }));

    socket.on("marcar_leidos", seguro(socket, "marcar_leidos", async ({ conversacionId } = {}) => {
      const r = await ConversacionService.marcarLeidos(socket.usuario, conversacionId);
      if (r.actualizados) socket.to(conversacionId).emit("mensajes_leidos", { conversacionId, por: socket.userId });
      return r;
    }));

    // "Escribiendo" solo se reenvía si el socket ya se unió (con permiso) a la sala
    const escribiendo = (evento, salida) =>
      seguro(socket, evento, async ({ conversacionId } = {}) => {
        if (socket.rooms.has(conversacionId)) socket.to(conversacionId).emit(salida, { userId: socket.userId });
      });
    socket.on("escribiendo", escribiendo("escribiendo", "usuario_escribiendo"));
    socket.on("dejo_de_escribir", escribiendo("dejo_de_escribir", "usuario_dejo_escribir"));
  });
};
