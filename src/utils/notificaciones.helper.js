const prisma = require('../config/db.config');

const crear = (id_usuario, tipo, payload) => prisma.notificaciones.create({
  data: { id_usuario, tipo, payload }
});

const crearParaCandidatos = async (ids, tipo, payload) => {
  const resultado = await prisma.notificaciones.createMany({
    data: ids.map((id_usuario) => ({ id_usuario, tipo, payload })),
    skipDuplicates: true,
  });
  if (resultado.count > 0) {
    global.io?.to(ids.map((id) => `user:${id}`)).emit('nueva_notificacion', { tipo });
  }
  return resultado;
};

const notificar = {

  //cuando candidato da like, notificar a empresa
  nuevoMatch: ({id_empresa, candidato, oferta, matchId}) => 
    crear(id_empresa, 'nuevo_match', {
      candidato, 
      oferta,
      matchId,
    }),

  //Empresa acepto, notificar a candidato
  matchAceptado: ({id_candidato, empresa, oferta, matchId}) => 
    crear(id_candidato, 'match_aceptado', {
      empresa, 
      oferta,
      matchId,
    }),

  //Empresa rechazo, notificar a candidato
  matchRechazado: ({id_candidato, empresa, oferta, matchId}) => 
    crear(id_candidato, 'match_rechazado', {
      empresa, 
      oferta,
      matchId,
    }),

  //Candidato retiró su postulación, notificar a empresa
  matchRetirado: ({ id_empresa, candidato, oferta, matchId }) =>
    crear(id_empresa, 'match_retirado', {
      candidato,
      oferta,
      matchId,
    }),

  //Cuando empresa crea una oferta, notificar a candidatos
  nuevaOferta: (ids_candidatos, { empresa, oferta, ofertaId }) =>
    crearParaCandidatos(ids_candidatos, 'nueva_oferta', { empresa, oferta, ofertaId }),

  //Oferta cerrada, notificar a candidatos que dieron like pero no fueron aceptados
  ofertaCerrada: (ids_candidatos, { empresa, oferta, ofertaId}) =>
    crearParaCandidatos(ids_candidatos, 'oferta_cerrada', { empresa, oferta, ofertaId }),

  // Reseña recibida, notifica al receptor
  resenaRecibida: ({ id_receptor, de, raiting, matchId }) =>
    crear(id_receptor, "resena_recibida", {
      de,
      raiting,
      matchId,
    }),

  // Mensaje recibido, se llamará desde chat.socket.js
  mensajeRecibido: ({ id_receptor, de, matchId }) =>
    crear(id_receptor, "mensaje_recibido", {
      de,
      matchId,
    }),
}

module.exports = { notificar };
