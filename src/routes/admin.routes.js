const { Router } = require("express");
const ctrl = require("../controllers/admin.controller");
const auth = require("../middlewares/auth.middleware");

const router = Router();

router.use(auth, auth.soloRoles("admin"));

router.get("/stats",       ctrl.getStats);
router.get("/usuarios",    ctrl.getUsuarios);
router.get("/usuarios/:id", ctrl.getUsuarioById);
router.get("/candidatos",  ctrl.getCandidatos);
router.get("/empresas",    ctrl.getEmpresas);
router.get("/ofertas",     ctrl.getOfertas);
router.get("/matches",     ctrl.getMatches);
router.get("/metricas",    ctrl.getMetricas);

router.patch("/usuarios/:id/suspender", ctrl.suspenderUsuario);
router.patch("/usuarios/:id/activar",   ctrl.activarUsuario);
router.patch("/ofertas/:id/estado",     ctrl.cambiarEstadoOferta);

router.get("/config",            ctrl.getConfiguracion);
router.put("/config",            ctrl.actualizarConfiguracion);
router.post("/config/restaurar", ctrl.restaurarConfiguracion);

module.exports = router;
