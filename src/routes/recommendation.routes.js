const { Router } = require("express");
const auth = require("../middlewares/auth.middleware");
const rateLimit = require("../middlewares/rateLimit.middleware");
const { getRecommendations } = require("../controllers/recommendation.controller");

const router = Router();

// Cada llamada consume la API externa de IA: requiere sesión y se limita por usuario
router.get(
  "/:idUsuario",
  auth,
  auth.soloRoles("candidato", "admin"),
  rateLimit({ ventanaMs: 60_000, max: Number(process.env.IA_RATE_LIMIT) || 5 }),
  getRecommendations
);

module.exports = router;
