const jwt = require("jsonwebtoken");
const { jwt: jwtConfig } = require("../config/env.config");
const Configuracion = require("../services/configuracion.service");

const LECTURA = ["GET", "HEAD", "OPTIONS"];
// Rutas que siguen abiertas en mantenimiento: iniciar sesión (para que el admin entre) y la config pública
const EXCEPCIONES = ["/api/auth/login", "/api/config/publica"];

/**
 * Modo mantenimiento: si está activo, rechaza con 503 toda escritura que no venga de un admin.
 * Las consultas (GET) siguen funcionando para no romper la navegación.
 */
const mantenimiento = async (req, res, next) => {
  try {
    if (LECTURA.includes(req.method) || EXCEPCIONES.includes(req.path)) return next();
    if (!(await Configuracion.obtener("modo_mantenimiento"))) return next();

    const header = req.headers.authorization || "";
    if (header.startsWith("Bearer ")) {
      try {
        if (jwt.verify(header.slice(7), jwtConfig.secret).tipo === "admin") return next();
      } catch { /* token inválido: se trata como visitante */ }
    }
    return res.status(503).json({
      success: false,
      message: "La plataforma está en mantenimiento. Intenta de nuevo más tarde.",
    });
  } catch (err) {
    next(err);
  }
};

module.exports = mantenimiento;
