const { findByUsuarioId } = require("../models/candidato.model");
const ofertaModel         = require("../models/oferta.model");
const { buildPrompt }     = require("../utils/buildPrompt");
const { preguntarIA }     = require("./ia.service");
const { calcularScore } = require("../utils/score.helper");

const MAX_OFERTAS_PROMPT = 25;

/**
 * Pre-filtro antes de enviar al modelo: prioriza las ofertas que comparten al menos una
 * habilidad con el candidato (las que no comparten ninguna quedan al final) y limita la
 * cantidad para acotar el tamaño del prompt.
 */
const preFilter = (candidate, offers) => {
  const habilidades = new Set(
    (candidate.habilidadEmpleados || []).map((h) => h.habilidad?.nombre?.toLowerCase()).filter(Boolean)
  );
  const coincidencias = (o) =>
    (o.habilidades_ofertas || []).filter((h) => habilidades.has(h.habilidad?.nombre?.toLowerCase())).length;
  return offers
    .map((o) => ({ o, n: coincidencias(o) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, MAX_OFERTAS_PROMPT)
    .map(({ o }) => o);
};

/** Extrae y valida el JSON {"recomendaciones":[...]} de la respuesta del modelo. */
const parsearRespuesta = (aiResponse, idsValidos) => {
  const match = aiResponse.match(/\{[\s\S]*\}/);
  if (!match) throw { status: 502, message: "El modelo no devolvió un JSON válido" };
  let json;
  try {
    json = JSON.parse(match[0]);
  } catch {
    throw { status: 502, message: "El modelo no devolvió un JSON válido" };
  }
  const lista = Array.isArray(json.recomendaciones) ? json.recomendaciones : [];
  // Descarta ofertas inventadas por el modelo
  return { recomendaciones: lista.filter((r) => idsValidos.has(Number(r.id_oferta))) };
};

const generateRecommendations = async (idUsuario) => {
  const candidate = await findByUsuarioId(idUsuario);
  if (!candidate) throw { status: 404, message: "Crea tu perfil de candidato para recibir recomendaciones" };

  const offers = await ofertaModel.findAllActive();
  if (!offers.length) return { recomendaciones: [] };

  const filtradas = preFilter(candidate, offers);
  try {
    const aiResponse = await preguntarIA(buildPrompt(candidate, filtradas));
    return parsearRespuesta(aiResponse, new Set(filtradas.map((o) => o.id_ofertas)));
  } catch (error) {
    if (error.status !== 502 && error.status !== 503) throw error;
    return {
      origen: "compatibilidad",
      recomendaciones: offers.map((oferta) => ({
        id_oferta: oferta.id_ofertas,
        score_match: calcularScore(candidate.habilidadEmpleados || [], oferta.habilidades_ofertas),
      })),
    };
  }
};

module.exports = { generateRecommendations, preFilter, parsearRespuesta };
