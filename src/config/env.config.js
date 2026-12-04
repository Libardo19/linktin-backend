require("dotenv").config();

const required = [
  "DATABASE_URL",
  "JWT_SECRET",
  "JWT_EXPIRES_IN",
  "PORT",
  "OPENROUTER_API_KEY",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_KEY",
];

// Orígenes permitidos para CORS (HTTP y Socket.IO). CORS_ORIGINS admite una lista separada por comas;
// CLIENT_URL se mantiene por compatibilidad.
const corsOrigins = (process.env.CORS_ORIGINS || process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

required.forEach((key) => {
  if (!process.env[key]) {
    console.error(`Variable de entorno faltante: ${key}`);
    process.exit(1);
  }
});

module.exports = {
  port:        process.env.PORT,
  nodeEnv:     process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL,
  jwt: {
    secret:    process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN,
  },
  openrouterApiKey: process.env.OPENROUTER_API_KEY,
  corsOrigins,
};