const jwt = require("jsonwebtoken");
const { jwt: jwtConfig } = require("../config/env.config");
const AuthModel = require("../models/auth.model");

const extraerToken = (req) => {
  const authHeader = req.headers["authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return authHeader.split(" ")[1];
};

/**
 * Verifica un token y que el usuario siga existiendo y activo.
 * Devuelve el payload con el tipo vigente en BD (un cambio de rol o una suspensión
 * surte efecto de inmediato, sin esperar a que el JWT expire).
 */
const verificarToken = async (token) => {
  const payload = jwt.verify(token, jwtConfig.secret);
  const usuario = await AuthModel.findById(payload.id);
  if (!usuario) throw { status: 401, message: "Usuario no encontrado" };
  if (!usuario.activo) throw { status: 403, message: "Cuenta suspendida" };
  return { id: usuario.id_usuarios, email: usuario.email, tipo: usuario.tipo };
};

/**
 * Verifica el JWT en el header Authorization.
 * Si es válido, adjunta el payload en req.usuario.
 * Uso: router.get('/ruta-privada', authMiddleware, controller)
 */
const authMiddleware = async (req, res, next) => {
  const token = extraerToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: "Token no proporcionado" });
  }

  try {
    req.usuario = await verificarToken(token);
    next();
  } catch (err) {
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    if (err.name === "TokenExpiredError" || err.name === "JsonWebTokenError" || err.name === "NotBeforeError") {
      const message = err.name === "TokenExpiredError" ? "Token expirado" : "Token inválido";
      return res.status(401).json({ success: false, message });
    }
    next(err);
  }
};

/**
 * Igual que authMiddleware pero no exige token: si viene y es válido adjunta req.usuario,
 * si no viene sigue como visitante. Un token inválido sí se rechaza.
 */
authMiddleware.opcional = async (req, res, next) => {
  if (!extraerToken(req)) return next();
  return authMiddleware(req, res, next);
};

/** Restringe la ruta a uno o varios tipos de usuario. Usar después de authMiddleware. */
authMiddleware.soloRoles = (...roles) => (req, res, next) => {
  if (!req.usuario || !roles.includes(req.usuario.tipo)) {
    return res.status(403).json({ success: false, message: "No tienes permiso para realizar esta acción" });
  }
  next();
};

authMiddleware.verificarToken = verificarToken;

module.exports = authMiddleware;
