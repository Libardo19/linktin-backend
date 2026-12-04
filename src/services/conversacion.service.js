const ChatModel = require("../models/chat.model");

const verificarParticipante = async (conversacionId, usuarioToken) => {
  if (!(await ChatModel.esParticipante(conversacionId, usuarioToken.id)))
    throw { status: 403, message: "No perteneces a esta conversación" };
};

/**
 * Obtiene o crea la conversación entre el usuario y otro.
 * Solo se crea entre un candidato y una empresa con un match aceptado entre ellos;
 * el admin puede abrir conversación con cualquier usuario.
 */
const obtenerOCrear = async (usuarioToken, otroUsuarioId) => {
  if (typeof otroUsuarioId !== "string" || !otroUsuarioId.trim())
    throw { status: 400, message: "otroUsuarioId es obligatorio" };
  if (otroUsuarioId === usuarioToken.id)
    throw { status: 400, message: "No puedes abrir una conversación contigo mismo" };

  const otro = await ChatModel.findUsuario(otroUsuarioId);
  if (!otro || !otro.activo) throw { status: 404, message: "Usuario no encontrado" };

  const existente = await ChatModel.findEntre(usuarioToken.id, otroUsuarioId);
  if (existente) return existente;

  if (usuarioToken.tipo !== "admin") {
    const par = { [usuarioToken.tipo]: usuarioToken.id, [otro.tipo]: otro.id_usuarios };
    const permitido = par.candidato && par.empresa && (await ChatModel.hayMatchAceptado(par.candidato, par.empresa));
    if (!permitido)
      throw { status: 403, message: "Solo puedes chatear con usuarios con los que tienes un match aceptado" };
  }
  return ChatModel.crear(usuarioToken.id, otroUsuarioId);
};

const listar = async (usuarioToken) => ChatModel.findDeUsuario(usuarioToken.id);

const historial = async (usuarioToken, conversacionId, opciones) => {
  await verificarParticipante(conversacionId, usuarioToken);
  return ChatModel.findMensajes(conversacionId, opciones);
};

const marcarLeidos = async (usuarioToken, conversacionId) => {
  await verificarParticipante(conversacionId, usuarioToken);
  const r = await ChatModel.marcarLeidos(conversacionId, usuarioToken.id);
  return { actualizados: r.count };
};

module.exports = { verificarParticipante, obtenerOCrear, listar, historial, marcarLeidos };
