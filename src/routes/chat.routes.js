const { Router } = require("express");
const auth = require("../middlewares/auth.middleware");
const ConversacionService = require("../services/conversacion.service");

const router = Router();
router.use(auth);

router.post("/conversacion", async (req, res, next) => {
  try {
    const data = await ConversacionService.obtenerOCrear(req.usuario, req.body?.otroUsuarioId);
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

router.get("/conversaciones", async (req, res, next) => {
  try {
    const data = await ConversacionService.listar(req.usuario);
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

// GET /api/chat/conversaciones/:id/mensajes?antesDe=<id_mensaje>&limite=30
router.get("/conversaciones/:id/mensajes", async (req, res, next) => {
  try {
    const data = await ConversacionService.historial(req.usuario, req.params.id, req.query);
    res.json({ success: true, ...data });
  } catch (err) { next(err); }
});

router.patch("/conversaciones/:id/leer", async (req, res, next) => {
  try {
    const data = await ConversacionService.marcarLeidos(req.usuario, req.params.id);
    res.json({ success: true, ...data });
  } catch (err) { next(err); }
});

module.exports = router;
