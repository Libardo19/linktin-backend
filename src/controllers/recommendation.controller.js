const { generateRecommendations } = require("../services/recommendation.service");

/**
 * GET /api/recommendations/:idUsuario
 * Un candidato solo puede pedir sus propias recomendaciones; el admin puede pedir las de cualquiera.
 */
const getRecommendations = async (req, res, next) => {
  try {
    const { idUsuario } = req.params;
    if (req.usuario.tipo !== "admin" && idUsuario !== req.usuario.id) {
      return res.status(403).json({ success: false, message: "Solo puedes consultar tus propias recomendaciones" });
    }
    const recommendations = await generateRecommendations(idUsuario);
    return res.status(200).json({ success: true, ...recommendations });
  } catch (err) {
    next(err);
  }
};

module.exports = { getRecommendations };
