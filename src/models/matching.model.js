const prisma = require('../config/db.config');

// Selector candidato - sin cv_url
const MATCH_CANDIDATO = {
  id_match:       true,
  compatibilidad: true,
  estadoUsuario:  true,
  estadoEmpresa:  true,
  fechaMatch:     true,
  oferta: {
    select: {
      id_ofertas:   true,
      titulo:       true,
      modalidad:    true,
      estado:       true,
      fecha_cierre: true,
      perfil_empresa: {
        select: {
          id_usuarios: true,
          nombre:   true,
          logo_url: true,
          sector: {
            select: {
              nombre: true
            },
          },
        },
      },
    },
  },
};

// Selector empresa - con cv_url
const MATCH_EMPRESA = {
  id_match:       true,
  compatibilidad: true,
  estadoUsuario:  true,
  estadoEmpresa:  true,
  fechaMatch:     true,
  cv_url:         true,
  oferta: {
    select: {
      id_ofertas: true,
      titulo: true,
      habilidades_ofertas: {
        select: {
          habilidad: {
            select: { nombre: true }
          },
        },
      },
    },
  },
  usuario: {
    select: {
      id_usuarios:   true,
      perfil_candidato: {
        select: {
          nombres:         true,
          apellidos:       true,
          foto_url:       true,
          ubicacion:      true,
          reputacion:     true,
          biografia:      true,
          github_url:     true,
          portafolio_url: true,
          habilidadEmpleados: {
            select: {
              nivel: true,
              habilidad: {
                select: {
                  nombre:     true,
                  categoria:  true
                },
              },
            },
          },
        },
      },
    },
  },
};

// Queries comunes
const findCandidatoConHabilidades = async (id_usuarios) =>
  prisma.perfilCandidato.findUnique({
  where: {
    id_usuarios: id_usuarios
  },
  include: {
    habilidadEmpleados: {
      include: {
        habilidad: {
          select: {
            nombre:         true,
            id_habilidades: true
          },
        },
      },
    },
  },
});

const findOfertaConHabilidades = async (id_ofertas) =>
  prisma.ofertas.findUnique({
  where: { id_ofertas},
  include: {
    habilidades_ofertas: {
      include: {
        habilidad: {
          select: {
            nombre: true
          },
        },
      },
    },
    perfil_empresa: {
      select: {
        id_usuarios: true,
        nombre: true,
      },
    },
  },
});

const findMatchExistente = async (id_usuarios, id_ofertas) =>
  prisma.matches.findUnique({
  where: {
    id_usuarios_id_ofertas: {
      id_usuarios,
      id_ofertas
    },
  },
});

// estadoUsuario "aceptado" = like / postulación; "rechazado" = descartada (swipe a la izquierda) o retirada
const createMatch = async ({ id_usuarios, id_ofertas, compatibilidad, cv_url, estadoUsuario = "aceptado" }) =>
  prisma.matches.create({
  data: {
    id_usuarios,
    id_ofertas,
    compatibilidad,
    cv_url: cv_url || null,
    estadoUsuario,
    estadoEmpresa: "pendiente"
  },
  select: MATCH_CANDIDATO,
});

// Convierte una oferta descartada en postulación
const repostular = async (id_match, { compatibilidad, cv_url }) =>
  prisma.matches.update({
    where: { id_match },
    data: { estadoUsuario: "aceptado", compatibilidad, cv_url: cv_url || null, fechaMatch: new Date() },
    select: MATCH_CANDIDATO,
  });

// Postulaciones (likes) del candidato desde una fecha, para el límite diario
const countPostulacionesDesde = async (id_usuarios, desde) =>
  prisma.matches.count({ where: { id_usuarios, estadoUsuario: "aceptado", fechaMatch: { gte: desde } } });

//Feed candidato: sus postulaciones ordenadas por score
const findFeedCandidato = async (id_usuarios) => prisma.matches.findMany({
  where: {
    id_usuarios,
    estadoUsuario: { not: "rechazado"},
    oferta: { estado: "activa"},
  },
  select: MATCH_CANDIDATO,
  orderBy: {
    compatibilidad: 'desc'
  },
});

// Feed empresa: candidatos postulados a su oferta con score y CV
const findFeedEmpresa = async (id_ofertas) =>
  prisma.matches.findMany({
    where: {
      id_ofertas,
      estadoUsuario: "aceptado",
      estadoEmpresa: { not: "rechazado" },
    },
    select:  MATCH_EMPRESA,
    orderBy: { compatibilidad: "desc" },
  });

// Matches efectivos: ambos aceptaron
const findMatchesEfectivos = async (id_usuarios) =>
  prisma.matches.findMany({
    where:   { id_usuarios, estadoUsuario: "aceptado", estadoEmpresa: "aceptado" },
    select:  MATCH_CANDIDATO,
    orderBy: { fechaMatch: "desc" },
  });

const findMatchById = async (id_match) =>
  prisma.matches.findUnique({
    where: { id_match },
    include: {
      oferta: {
        select: {
          titulo: true,
          perfil_empresa: { select: { id_usuarios: true, nombre: true } },
        },
      },
    },
  });

// Detalle completo de un match (oferta + candidato) para la vista de detalle
const findDetalle = async (id_match) =>
  prisma.matches.findUnique({
    where: { id_match },
    select: {
      id_match: true, id_usuarios: true, compatibilidad: true, estadoUsuario: true,
      estadoEmpresa: true, fechaMatch: true, cv_url: true,
      oferta: {
        select: {
          id_ofertas: true, titulo: true, descripcion: true, requisitos: true, direccion: true,
          modalidad: true, tipo_empleo: true, pago: true, estado: true, fecha_publicacion: true, fecha_cierre: true,
          habilidades_ofertas: { select: { nivelRequerido: true, obligatoria: true, habilidad: { select: { nombre: true } } } },
          perfil_empresa: {
            select: {
              id_usuarios: true, nombre: true, logo_url: true, ubicacion: true, website: true, descripcion: true,
              sector: { select: { nombre: true } },
            },
          },
        },
      },
      usuario: {
        select: {
          id_usuarios: true,
          perfil_candidato: {
            select: {
              nombres: true, apellidos: true, foto_url: true, ubicacion: true, reputacion: true, biografia: true,
              github_url: true, portafolio_url: true, hoja_vida: true,
              habilidadEmpleados: { select: { nivel: true, habilidad: { select: { nombre: true } } } },
              experiencia_candidatos: { select: { empresa: true, cargo: true, anio_inicio: true, anio_fin: true }, orderBy: { anio_inicio: "desc" } },
              educacion_candidatos: { select: { institucion: true, titulo: true, anio_inicio: true, anio_fin: true }, orderBy: { anio_inicio: "desc" } },
            },
          },
        },
      },
      resenas: { select: { id_enviado: true, raiting: true, comentario: true, fecha_envio: true } },
    },
  });

const updateEstado = async (id_match, campo, estado, selector) =>
  prisma.matches.update({
    where:  { id_match },
    data:   { [campo]: estado },
    select: selector,
  });

const findCandidatosByEmpresa = async (id_empresas) =>
  prisma.matches.findMany({
    where: {
      oferta: { id_empresas },
      estadoUsuario: "aceptado",
    },
    select: MATCH_EMPRESA,
    orderBy: { compatibilidad: "desc" },
  });

  module.exports = {
  findCandidatoConHabilidades,
  findOfertaConHabilidades,
  findMatchExistente,
  createMatch,
  repostular,
  countPostulacionesDesde,
  findFeedCandidato,
  findFeedEmpresa,
  findMatchesEfectivos,
  findMatchById,
  findDetalle,
  updateEstado,
  findCandidatosByEmpresa,
  MATCH_CANDIDATO,
  MATCH_EMPRESA,
  };