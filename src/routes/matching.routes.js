const {Router} = require('express');
const ctrl = require('../controllers/matching.controller');
const auth = require('../middlewares/auth.middleware');

const router = Router();

router.use(auth);

// Candidato
router.post("/like/:ofertaId", ctrl.darLike);
router.post("/descartar/:ofertaId", ctrl.descartar);
router.post("/descartar/:ofertaId", ctrl.descartar);
router.patch("/:id/retirar", ctrl.retirarLike);
router.get("/mis-postulaciones", ctrl.feedCandidato);
router.get("/mis_matches", ctrl.misMatches);

// Empresa
router.get("/empresa/candidatos", ctrl.getCandidatosEmpresa);
router.get("/oferta/:ofertaId/candidatos", ctrl.feedEmpresa);
router.patch("/:id/aceptar", ctrl.aceptar);

// Detalle (al final para no capturar las rutas anteriores)
router.get("/:id", ctrl.detalle);
router.patch("/:id/rechazar", ctrl.rechazar);

module.exports = router;