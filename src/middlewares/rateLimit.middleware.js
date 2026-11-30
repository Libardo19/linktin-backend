/**
 * Límite de peticiones en memoria por usuario (o IP si no hay sesión), con ventana fija.
 * Suficiente para una sola instancia del backend; protege endpoints costosos como la IA.
 */
const rateLimit = ({ ventanaMs = 60_000, max = 5, mensaje = "Demasiadas solicitudes, intenta más tarde" } = {}) => {
  const contadores = new Map();

  return (req, res, next) => {
    const ahora = Date.now();
    const clave = req.usuario?.id || req.ip;
    let c = contadores.get(clave);
    if (!c || ahora >= c.reinicio) {
      c = { total: 0, reinicio: ahora + ventanaMs };
      contadores.set(clave, c);
    }
    c.total++;

    // Limpieza ocasional de entradas vencidas
    if (contadores.size > 1000) for (const [k, v] of contadores) if (ahora >= v.reinicio) contadores.delete(k);

    if (c.total > max) {
      res.set("Retry-After", String(Math.ceil((c.reinicio - ahora) / 1000)));
      return res.status(429).json({ success: false, message: mensaje });
    }
    next();
  };
};

module.exports = rateLimit;
