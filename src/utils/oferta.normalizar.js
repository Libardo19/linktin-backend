/**
 * Normaliza los valores de una oferta que llegan desde distintos clientes.
 * Modalidad: se guarda siempre en español (presencial | remoto | hibrido).
 */
const MODALIDADES = ["presencial", "remoto", "hibrido"];

const MAPA_MODALIDAD = {
  presencial: "presencial", onsite: "presencial", "on-site": "presencial",
  remoto: "remoto", remote: "remoto",
  hibrido: "hibrido", "híbrido": "hibrido", hybrid: "hibrido",
};

const normalizarModalidad = (valor) => {
  if (valor === undefined || valor === null || valor === "") return valor;
  const clave = String(valor).toLowerCase().trim().replace(/\s+/g, "");
  return MAPA_MODALIDAD[clave] || MAPA_MODALIDAD[clave.replace(/-/g, "")] || null;
};

/** Acepta número o texto ("2500000", "2.500.000", "$ 2500000 - 3000000") y devuelve el primer valor numérico. */
const normalizarPago = (valor) => {
  if (valor === undefined) return undefined;
  if (valor === null || valor === "") return null;
  if (typeof valor === "number") return valor;
  const match = String(valor).replace(/[.,](?=\d{3}\b)/g, "").match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
};

module.exports = { MODALIDADES, normalizarModalidad, normalizarPago };
