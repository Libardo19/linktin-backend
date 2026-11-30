/**
 * Seed controlado e idempotente (se puede ejecutar varias veces sin duplicar):
 *  - Catálogo base de sectores y habilidades.
 *  - Usuario administrador, solo si se definen ADMIN_EMAIL y ADMIN_PASSWORD.
 * No crea candidatos, empresas ni ofertas de ejemplo.
 *
 * Uso: npm run db:seed
 */
require("dotenv").config({ quiet: true });
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const SECTORES = [
  "Tecnología", "Finanzas", "Salud", "Educación", "Comercio", "Manufactura",
  "Telecomunicaciones", "Consultoría", "Gobierno", "Energía", "Logística", "Otro",
];

const HABILIDADES = {
  Lenguajes: ["JavaScript", "TypeScript", "Python", "Java", "C#", "PHP", "Go", "Kotlin", "Swift", "C++"],
  Frontend: ["React", "Next.js", "Angular", "Vue.js", "HTML", "CSS", "Tailwind CSS"],
  Backend: ["Node.js", "Express", "NestJS", "Django", "Spring Boot", ".NET", "Laravel"],
  "Bases de datos": ["SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "Prisma"],
  DevOps: ["Docker", "Kubernetes", "AWS", "Azure", "Google Cloud", "CI/CD", "Linux"],
  Datos: ["Power BI", "Excel", "Pandas", "Machine Learning"],
  Herramientas: ["Git", "Scrum", "Figma", "Jira"],
  Móvil: ["React Native", "Flutter", "Android", "iOS"],
};

const sembrarCatalogo = async () => {
  for (const nombre of SECTORES) {
    await prisma.sectores.upsert({ where: { nombre }, update: {}, create: { nombre } });
  }
  for (const [categoria, nombres] of Object.entries(HABILIDADES)) {
    for (const nombre of nombres) {
      await prisma.habilidades.upsert({ where: { nombre }, update: {}, create: { nombre, categoria } });
    }
  }
  const total = Object.values(HABILIDADES).flat().length;
  console.log(`[seed] Catálogo: ${SECTORES.length} sectores, ${total} habilidades`);
};

const sembrarAdmin = async () => {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.log("[seed] ADMIN_EMAIL / ADMIN_PASSWORD no definidos: no se crea administrador");
    return;
  }
  if (password.length < 8) throw new Error("ADMIN_PASSWORD debe tener al menos 8 caracteres");

  const existente = await prisma.usuario.findUnique({ where: { email } });
  if (existente) {
    if (existente.tipo !== "admin") throw new Error(`${email} ya existe y no es administrador`);
    console.log(`[seed] Administrador ${email} ya existe`);
    return;
  }
  await prisma.usuario.create({
    data: {
      id_usuarios: crypto.randomBytes(5).toString("hex"),
      email,
      password: await bcrypt.hash(password, 10),
      tipo: "admin",
    },
  });
  console.log(`[seed] Administrador ${email} creado`);
};

(async () => {
  try {
    await sembrarCatalogo();
    await sembrarAdmin();
  } catch (err) {
    console.error("[seed] Error:", err.message);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
})();
