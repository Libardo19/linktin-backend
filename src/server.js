const { createServer } = require("http");
const { Server } = require("socket.io");
const app = require("./app");
const { port, corsOrigins } = require("./config/env.config");
const initBuckets = require("./config/initBuckets");
const prisma = require("./config/db.config");

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: corsOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

global.io = io;

require("./services/chat.service")(io);

const iniciar = async () => {
  // Los buckets de Storage deben existir antes de aceptar subidas
  try {
    await initBuckets();
  } catch (err) {
    console.error("[Storage] No se pudieron verificar los buckets:", err.message);
  }

  httpServer.listen(port, () => {
    console.log(`🚀 LinkTin API corriendo en http://localhost:${port}`);
    console.log(`📋 Entorno: ${process.env.NODE_ENV}`);
    console.log(`🔌 Socket.IO activo (orígenes: ${corsOrigins.join(", ")})`);
  });
};

// Tras un error no controlado el proceso queda en estado desconocido: se cierra de forma ordenada
// y el gestor (Docker restart, nodemon, PM2) lo vuelve a levantar.
const cerrar = (motivo, err) => {
  console.error(`${motivo}:`, err);
  httpServer.close(() => prisma.$disconnect().finally(() => process.exit(1)));
  setTimeout(() => process.exit(1), 5000).unref();
};

process.on("uncaughtException", (err) => cerrar("uncaughtException", err));

process.on("unhandledRejection", (reason) => {
  console.error("unhandledRejection:", reason);
});

iniciar();
