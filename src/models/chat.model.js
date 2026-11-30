const prisma = require("../config/db.config");

const PARTICIPANTE = {
  id_usuarios: true,
  email: true,
  tipo: true,
  perfil_candidato: { select: { nombres: true, apellidos: true, foto_url: true } },
  perfil_empresa: { select: { nombre: true, logo_url: true } },
};

const MENSAJE = {
  id_mensajes: true,
  contenido: true,
  fecha_envio: true,
  leido: true,
  conversacionId: true,
  id_usuario: true,
  usuario: { select: { id_usuarios: true, email: true } },
};

const esParticipante = async (conversacionId, id_usuarios) => {
  if (typeof conversacionId !== "string" || !conversacionId) return false;
  const n = await prisma.conversacion.count({
    where: { id: conversacionId, participantes: { some: { id_usuarios } } },
  });
  return n > 0;
};

const findEntre = async (a, b) =>
  prisma.conversacion.findFirst({
    where: {
      AND: [
        { participantes: { some: { id_usuarios: a } } },
        { participantes: { some: { id_usuarios: b } } },
      ],
    },
    include: {
      participantes: { select: PARTICIPANTE },
      mensajes: { orderBy: { fecha_envio: "desc" }, take: 1, select: MENSAJE },
    },
  });

const crear = async (a, b) =>
  prisma.conversacion.create({
    data: { participantes: { connect: [{ id_usuarios: a }, { id_usuarios: b }] } },
    include: { participantes: { select: PARTICIPANTE }, mensajes: { take: 1, select: MENSAJE } },
  });

/** Conversaciones del usuario con su último mensaje y cuántos mensajes no ha leído. */
const findDeUsuario = async (id_usuarios) => {
  const conversaciones = await prisma.conversacion.findMany({
    where: { participantes: { some: { id_usuarios } } },
    include: {
      participantes: { select: PARTICIPANTE },
      mensajes: { orderBy: { fecha_envio: "desc" }, take: 1, select: MENSAJE },
    },
    orderBy: { updatedAt: "desc" },
  });
  if (!conversaciones.length) return [];
  const noLeidos = await prisma.mensajes.groupBy({
    by: ["conversacionId"],
    where: {
      conversacionId: { in: conversaciones.map((c) => c.id) },
      id_usuario: { not: id_usuarios },
      leido: false,
    },
    _count: { _all: true },
  });
  const mapa = Object.fromEntries(noLeidos.map((n) => [n.conversacionId, n._count._all]));
  return conversaciones.map((c) => ({ ...c, noLeidos: mapa[c.id] || 0 }));
};

/**
 * Historial paginado hacia atrás: devuelve los `limite` mensajes anteriores a `antesDe`
 * (id de mensaje) en orden cronológico, e indica si quedan más por cargar.
 */
const findMensajes = async (conversacionId, { antesDe, limite } = {}) => {
  const take = Math.min(Math.max(parseInt(limite) || 30, 1), 100);
  const filas = await prisma.mensajes.findMany({
    where: {
      conversacionId,
      ...(antesDe ? { id_mensajes: { lt: parseInt(antesDe) } } : {}),
    },
    orderBy: { id_mensajes: "desc" },
    take: take + 1,
    select: MENSAJE,
  });
  const hayMas = filas.length > take;
  return { mensajes: filas.slice(0, take).reverse(), hayMas };
};

const crearMensaje = async ({ conversacionId, id_usuario, contenido }) => {
  const [mensaje] = await prisma.$transaction([
    prisma.mensajes.create({ data: { conversacionId, id_usuario, contenido }, select: MENSAJE }),
    // Actualiza updatedAt para que la conversación suba en la lista
    prisma.conversacion.update({ where: { id: conversacionId }, data: { updatedAt: new Date() } }),
  ]);
  return mensaje;
};

/** Marca como leídos los mensajes que el usuario recibió en la conversación. */
const marcarLeidos = async (conversacionId, id_usuario) =>
  prisma.mensajes.updateMany({
    where: { conversacionId, id_usuario: { not: id_usuario }, leido: false },
    data: { leido: true },
  });

const findParticipantes = async (conversacionId) => {
  const c = await prisma.conversacion.findUnique({
    where: { id: conversacionId },
    select: { participantes: { select: { id_usuarios: true } } },
  });
  return c ? c.participantes.map((p) => p.id_usuarios) : [];
};

/** ¿Existe un match aceptado por ambas partes entre este candidato y esta empresa? */
const hayMatchAceptado = async (idCandidato, idUsuarioEmpresa) =>
  (await prisma.matches.count({
    where: {
      id_usuarios: idCandidato,
      estadoUsuario: "aceptado",
      estadoEmpresa: "aceptado",
      oferta: { perfil_empresa: { id_usuarios: idUsuarioEmpresa } },
    },
  })) > 0;

const findUsuario = async (id_usuarios) =>
  prisma.usuario.findUnique({ where: { id_usuarios }, select: { id_usuarios: true, tipo: true, activo: true } });

const findNombre = async (id_usuarios) => {
  const u = await prisma.usuario.findUnique({
    where: { id_usuarios },
    select: {
      email: true,
      perfil_candidato: { select: { nombres: true, apellidos: true } },
      perfil_empresa: { select: { nombre: true } },
    },
  });
  if (!u) return "Un usuario";
  if (u.perfil_candidato) return `${u.perfil_candidato.nombres} ${u.perfil_candidato.apellidos}`.trim() || u.email;
  return u.perfil_empresa?.nombre || u.email;
};

module.exports = {
  esParticipante, findEntre, crear, findDeUsuario, findMensajes, crearMensaje,
  marcarLeidos, findParticipantes, hayMatchAceptado, findUsuario, findNombre,
};
