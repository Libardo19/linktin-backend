const { execSync } = require("child_process");
const path = require("path");

/**
 * Deja la BD de pruebas vacía y le aplica todas las migraciones desde cero con
 * `prisma migrate deploy` (así cada corrida valida también que las migraciones funcionan
 * en una BD nueva, como en Docker) y ejecuta el seed con un admin de pruebas.
 */
module.exports = async () => {
  require("./setup-env");
  const url = process.env.DATABASE_URL;
  // Protección: solo se vacía una BD local cuyo nombre indique que es de pruebas
  const nombreBD = new URL(url).pathname.slice(1);
  if (!/^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname) || !/(jest|test)/.test(nombreBD)) {
    throw new Error(`La suite solo corre sobre una BD local de pruebas. DATABASE_URL=${url}`);
  }

  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  await prisma.$executeRawUnsafe("DROP SCHEMA IF EXISTS public CASCADE");
  await prisma.$executeRawUnsafe("CREATE SCHEMA public");
  await prisma.$disconnect();

  const cwd = path.resolve(__dirname, "..");
  const env = { ...process.env, ADMIN_EMAIL: "admin@linktin.test", ADMIN_PASSWORD: "Admin12345" };
  execSync("npx prisma migrate deploy", { cwd, env, stdio: "pipe" });
  execSync("node prisma/seed.js", { cwd, env, stdio: "pipe" });
};
