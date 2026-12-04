const fs = require("fs");
const path = require("path");
const { api, prisma, conToken, registrar, loginAdmin, crearCandidato, crearEmpresaConOferta } = require("./helpers");

afterAll(() => prisma.$disconnect());

describe("C8 — despliegue: migraciones y seed", () => {
  test("todas las migraciones del repo quedaron aplicadas en una BD nueva", async () => {
    const dir = path.resolve(__dirname, "../prisma/migrations");
    const enRepo = fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory());
    const aplicadas = await prisma.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL`;
    expect(aplicadas.map((m) => m.migration_name).sort()).toEqual(enRepo.sort());
  });

  test("el seed deja catálogo y admin, y es idempotente", async () => {
    expect(await prisma.sectores.count()).toBeGreaterThanOrEqual(10);
    expect(await prisma.habilidades.count()).toBeGreaterThanOrEqual(40);
    expect(await prisma.usuario.count({ where: { tipo: "admin" } })).toBe(1);
  });

  test("el Dockerfile existe con ese nombre y migra al arrancar", () => {
    const docker = fs.readFileSync(path.resolve(__dirname, "../Dockerfile"), "utf8");
    expect(docker).toMatch(/prisma migrate deploy/);
  });
});

describe("Catálogos: solo el admin los amplía", () => {
  test("un candidato no puede crear habilidades nuevas al agregarlas a su perfil", async () => {
    const c = await crearCandidato([]);
    const r = await api().post(`/api/candidatos/${c.idCandidato}/habilidades`).set(conToken(c.token)).send({ nombre: "HabilidadInventada", nivel: "basico" });
    expect(r.status).toBe(400);
    expect(await prisma.habilidades.findFirst({ where: { nombre: "HabilidadInventada" } })).toBeNull();
    // Del catálogo sí, sin importar mayúsculas
    expect((await api().post(`/api/candidatos/${c.idCandidato}/habilidades`).set(conToken(c.token)).send({ nombre: "javascript", nivel: "basico" })).status).toBe(201);
  });

  test("una empresa no puede crear sectores nuevos", async () => {
    const e = await registrar("empresa");
    const perfil = await prisma.perfilEmpresa.findUnique({ where: { id_usuarios: e.usuario.id } });
    const r = await api().put(`/api/empresas/${perfil.id_empresas}`).set(conToken(e.token)).send({ sector: { nombre: "SectorInventado" } });
    expect(r.status).toBe(400);
    expect(await prisma.sectores.findFirst({ where: { nombre: "SectorInventado" } })).toBeNull();
  });
});

describe("Reseñas y reputación", () => {
  test("las reseñas recibidas requieren sesión", async () => {
    expect((await api().get("/api/resenas/usuario/abc")).status).toBe(401);
  });

  test("la reputación del candidato se actualiza con el promedio", async () => {
    const e = await crearEmpresaConOferta();
    const c = await crearCandidato();
    const id = (await api().post(`/api/matches/like/${e.oferta.id_ofertas}`).set(conToken(c.token)).send({})).body.data.id_match;
    await api().patch(`/api/matches/${id}/aceptar`).set(conToken(e.token));
    const r = await api().post("/api/resenas").set(conToken(e.token)).send({ id_match: id, raiting: 4.5 });
    expect(r.status).toBe(201);
    const perfil = await prisma.perfilCandidato.findUnique({ where: { id_usuarios: c.usuario.id } });
    expect(Number(perfil.reputacion)).toBe(4.5);
    const recibidas = await api().get(`/api/resenas/usuario/${c.usuario.id}`).set(conToken(c.token));
    expect(recibidas.body.data).toMatchObject({ promedio: 4.5, total: 1 });
  });
});

describe("Storage sin perfil", () => {
  test("un admin (sin perfil) recibe 404 en lugar de 500", async () => {
    const admin = await loginAdmin();
    for (const tipo of ["foto", "logo", "cv"]) {
      const r = await api().delete(`/api/storage/${tipo}`).set(conToken(admin.token));
      expect(r.status).toBe(404);
    }
  });
});

describe("Notificaciones", () => {
  test("el endpoint devuelve el contador real de no leídas", async () => {
    const c = await registrar("candidato");
    await prisma.notificaciones.createMany({ data: [1, 2, 3].map(() => ({ id_usuario: c.usuario.id, tipo: "nueva_oferta", payload: {} })) });
    const r = await api().get("/api/notificaciones").set(conToken(c.token));
    expect(r.body.noLeidas).toBeGreaterThanOrEqual(3);
  });
});

describe("Configuración del sistema (admin)", () => {
  test("se lee, se guarda, se valida y se restaura", async () => {
    const admin = await loginAdmin();
    const g = await api().get("/api/admin/config").set(conToken(admin.token));
    expect(g.status).toBe(200);
    expect(g.body.data.valores).toMatchObject({ nombre_sitio: "LinkTin", modo_mantenimiento: false });

    const p = await api().put("/api/admin/config").set(conToken(admin.token)).send({ nombre_sitio: "LinkTin Pruebas" });
    expect(p.body.data.valores.nombre_sitio).toBe("LinkTin Pruebas");
    expect((await api().get("/api/config/publica")).body.data.nombre_sitio).toBe("LinkTin Pruebas");

    expect((await api().put("/api/admin/config").set(conToken(admin.token)).send({ clave_rara: 1 })).status).toBe(400);
    expect((await api().put("/api/admin/config").set(conToken(admin.token)).send({ max_postulaciones_dia: -1 })).status).toBe(400);

    const rest = await api().post("/api/admin/config/restaurar").set(conToken(admin.token));
    expect(rest.body.data.valores.nombre_sitio).toBe("LinkTin");
  });

  test("modo mantenimiento bloquea escrituras de no-admin con 503 y permite consultas", async () => {
    const admin = await loginAdmin();
    const c = await registrar("candidato");
    await api().put("/api/admin/config").set(conToken(admin.token)).send({ modo_mantenimiento: true });
    try {
      expect((await api().post("/api/auth/register").send({ email: "x@y.test", password: "Clave12345", tipo: "candidato" })).status).toBe(503);
      expect((await api().put(`/api/candidatos/x`).set(conToken(c.token)).send({ nombres: "x" })).status).toBe(503);
      expect((await api().get("/api/ofertas")).status).toBe(200);
      expect((await api().post("/api/auth/login").send({ email: c.email, password: c.password })).status).toBe(200);
    } finally {
      const r = await api().put("/api/admin/config").set(conToken(admin.token)).send({ modo_mantenimiento: false });
      expect(r.status).toBe(200);
    }
  });

  test("el admin puede ver el detalle de un usuario", async () => {
    const admin = await loginAdmin();
    const c = await crearCandidato();
    const r = await api().get(`/api/admin/usuarios/${c.usuario.id}`).set(conToken(admin.token));
    expect(r.status).toBe(200);
    expect(r.body.data.perfil_candidato.habilidadEmpleados).toHaveLength(2);
    expect((await api().get("/api/admin/usuarios/noexiste1").set(conToken(admin.token))).status).toBe(404);
  });
});
