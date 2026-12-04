const { openrouterApiKey } = require("../config/env.config");

// Proveedor de IA: OpenRouter (API compatible con OpenAI). El modelo se puede cambiar con IA_MODEL.
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODELO = process.env.IA_MODEL || "openrouter/free";
const TIMEOUT_MS = 60_000;

const preguntarIA = async (prompt) => {
  if (!openrouterApiKey || process.env.IA_DESACTIVADA === "1") {
    throw { status: 503, message: "El servicio de recomendaciones no está configurado" };
  }

  let response;
  try {
    response = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openrouterApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: MODELO, messages: [{ role: "user", content: prompt }] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error("[IA] Error de red:", err.message);
    throw { status: 502, message: "No fue posible contactar el servicio de recomendaciones" };
  }

  if (!response.ok) {
    console.error(`[IA] OpenRouter respondió ${response.status}:`, (await response.text()).slice(0, 500));
    throw { status: 502, message: "El servicio de recomendaciones no está disponible en este momento" };
  }

  const data = await response.json();
  const message = data.choices?.[0]?.message;
  const content = message?.content || message?.reasoning;

  if (!content) {
    console.error("[IA] Respuesta inesperada:", JSON.stringify(data).slice(0, 500));
    throw { status: 502, message: "Respuesta inválida del modelo" };
  }

  return content;
};

module.exports = { preguntarIA };
