// Variables de entorno de la suite. Se cargan antes que src/config/env.config.js,
// y dotenv no sobrescribe variables ya definidas, así que el .env real no se usa en los tests.
const TEST_DB = process.env.TEST_DATABASE_URL || "postgresql://postgres:pruebas@127.0.0.1:5440/linktin_jest";

Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "0",
  DATABASE_URL: TEST_DB,
  DIRECT_URL: TEST_DB,
  JWT_SECRET: "secreto-de-pruebas",
  JWT_EXPIRES_IN: "1h",
  OPENROUTER_API_KEY: "clave-falsa-de-pruebas",
  // Storage apunta a un host inexistente: ningún test debe llegar a Supabase real
  SUPABASE_URL: "http://127.0.0.1:9",
  SUPABASE_SERVICE_KEY: "clave-falsa",
  CORS_ORIGINS: "http://localhost:3000",
  IA_RATE_LIMIT: "3",
});
