const Joi = require("joi");
const prisma = require("../config/db.config");

/**
 * Configuración del sistema persistida en la tabla configuracion_sistema (clave → valor JSON).
 * Los valores por defecto viven aquí; en BD solo se guardan los que el admin cambió.
 */
const DEFINICION = {
  nombre_sitio: {
    seccion: "Plataforma", etiqueta: "Nombre del sitio", tipo: "texto", defecto: "LinkTin",
    esquema: Joi.string().trim().min(1).max(60),
  },
  modo_mantenimiento: {
    seccion: "Plataforma", etiqueta: "Modo mantenimiento", tipo: "booleano", defecto: false,
    ayuda: "Mientras esté activo solo los administradores pueden hacer cambios; el resto solo puede consultar.",
    esquema: Joi.boolean(),
  },
  max_ofertas_activas_empresa: {
    seccion: "Límites del sistema", etiqueta: "Máximo de ofertas activas por empresa", tipo: "numero", defecto: 50,
    esquema: Joi.number().integer().min(1).max(10000),
  },
  max_postulaciones_dia: {
    seccion: "Límites del sistema", etiqueta: "Máximo de postulaciones por candidato al día", tipo: "numero", defecto: 100,
    esquema: Joi.number().integer().min(1).max(10000),
  },
};

const DEFECTOS = Object.fromEntries(Object.entries(DEFINICION).map(([k, d]) => [k, d.defecto]));

// Caché corta para no consultar la BD en cada petición (el middleware de mantenimiento corre siempre)
const TTL_MS = 5_000;
let cache = null;
let cacheHasta = 0;

const obtenerValores = async () => {
  if (cache && Date.now() < cacheHasta) return cache;
  const filas = await prisma.configuracionSistema.findMany();
  const valores = { ...DEFECTOS };
  for (const f of filas) if (f.clave in DEFINICION) valores[f.clave] = f.valor;
  cache = valores;
  cacheHasta = Date.now() + TTL_MS;
  return valores;
};

const obtener = async (clave) => (await obtenerValores())[clave];

const invalidarCache = () => { cache = null; cacheHasta = 0; };

/** Valores + metadatos para pintar el formulario del admin. */
const getConfiguracion = async () => {
  const valores = await obtenerValores();
  const campos = Object.entries(DEFINICION).map(([clave, d]) => ({
    clave, seccion: d.seccion, etiqueta: d.etiqueta, tipo: d.tipo, ayuda: d.ayuda || null,
    valor: valores[clave], defecto: d.defecto,
  }));
  return { valores, campos };
};

const esquemaActualizacion = Joi.object(
  Object.fromEntries(Object.entries(DEFINICION).map(([k, d]) => [k, d.esquema.optional()]))
).min(1).messages({ "object.min": "Debes enviar al menos un valor", "object.unknown": "Clave de configuración desconocida: {#label}" });

const actualizar = async (usuarioToken, cambios) => {
  const { error, value } = esquemaActualizacion.validate(cambios, { abortEarly: false });
  if (error) throw { status: 400, message: error.details.map((d) => d.message).join(". ") };

  await prisma.$transaction(
    Object.entries(value).map(([clave, valor]) =>
      prisma.configuracionSistema.upsert({
        where: { clave },
        create: { clave, valor, actualizado_por: usuarioToken.id },
        update: { valor, actualizado_por: usuarioToken.id },
      })
    )
  );
  invalidarCache();
  return getConfiguracion();
};

const restaurar = async () => {
  await prisma.configuracionSistema.deleteMany({});
  invalidarCache();
  return getConfiguracion();
};

module.exports = { DEFECTOS, obtener, obtenerValores, getConfiguracion, actualizar, restaurar, invalidarCache };
