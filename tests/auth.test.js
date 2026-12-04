const { api, prisma, conToken, registrar, loginAdmin } = require("./helpers");

afterAll(() => prisma.$disconnect());

describe("C1 — el registro público no crea administradores", () => {
  test("tipo admin se rechaza con 400 y no crea el usuario", async () => {
    const email = "intruso@linktin.test";
    const res = await api().post("/api/auth/register").send({ email, password: "Clave12345", tipo: "admin" });
    expect(res.status).toBe(400);
    expect(await prisma.usuario.findUnique({ where: { email } })).toBeNull();
  });
});

describe("C2 — el registro entrega token y deja la sesión iniciada", () => {
  test("devuelve token válido para /api/auth/me", async () => {
    const c = await registrar("candidato");
    expect(c.token).toEqual(expect.any(String));
    expect(c.usuario).toMatchObject({ email: c.email, tipo: "candidato" });
    const me = await api().get("/api/auth/me").set(conToken(c.token));
    expect(me.status).toBe(200);
    expect(me.body.data).toEqual({ id: c.usuario.id, email: c.email, tipo: "candidato" });
  });
});

describe("C3 — los datos del perfil se guardan al registrarse", () => {
  test("candidato con nombre y apellido planos", async () => {
    const c = await registrar("candidato", { nombre: "Laura", apellido: "Mejia" });
    const perfil = await prisma.perfilCandidato.findUnique({ where: { id_usuarios: c.usuario.id } });
    expect(perfil).toMatchObject({ nombres: "Laura", apellidos: "Mejia" });
  });

  test("candidato con profileData anidado (formato del frontend anterior)", async () => {
    const email = "anidado@linktin.test";
    const res = await api().post("/api/auth/register")
      .send({ email, password: "Clave12345", tipo: "candidato", profileData: { nombre: "Jorge", apellido: "Rojas" } });
    expect(res.status).toBe(201);
    const perfil = await prisma.perfilCandidato.findUnique({ where: { id_usuarios: res.body.data.usuario.id } });
    expect(perfil).toMatchObject({ nombres: "Jorge", apellidos: "Rojas" });
  });

  test("empresa usa el nombre enviado", async () => {
    const e = await registrar("empresa", { nombre: "Talento", apellido: "SAS" });
    const perfil = await prisma.perfilEmpresa.findUnique({ where: { id_usuarios: e.usuario.id } });
    expect(perfil.nombre).toBe("Talento SAS");
  });
});

describe("Suspender una cuenta invalida la sesión de inmediato", () => {
  test("el token de un usuario suspendido deja de servir y vuelve a servir al activarlo", async () => {
    const admin = await loginAdmin();
    const c = await registrar("candidato");
    expect((await api().get("/api/auth/me").set(conToken(c.token))).status).toBe(200);

    const s = await api().patch(`/api/admin/usuarios/${c.usuario.id}/suspender`).set(conToken(admin.token));
    expect(s.status).toBe(200);
    const bloqueado = await api().get("/api/candidatos/me").set(conToken(c.token));
    expect(bloqueado.status).toBe(403);
    expect(bloqueado.body.message).toBe("Cuenta suspendida");

    await api().patch(`/api/admin/usuarios/${c.usuario.id}/activar`).set(conToken(admin.token));
    expect((await api().get("/api/candidatos/me").set(conToken(c.token))).status).toBe(200);
  });

  test("el admin no puede suspenderse a sí mismo", async () => {
    const admin = await loginAdmin();
    const r = await api().patch(`/api/admin/usuarios/${admin.usuario.id}/suspender`).set(conToken(admin.token));
    expect(r.status).toBe(400);
  });

  test("las rutas /api/admin rechazan a usuarios que no son admin", async () => {
    const e = await registrar("empresa");
    expect((await api().get("/api/admin/usuarios").set(conToken(e.token))).status).toBe(403);
  });
});

describe("Listados del admin", () => {
  test("candidatos y empresas incluyen usuario.id_usuarios (necesario para suspender desde esas tablas)", async () => {
    const admin = await loginAdmin();
    await registrar("candidato");
    await registrar("empresa");
    const c = await api().get("/api/admin/candidatos").set(conToken(admin.token));
    const e = await api().get("/api/admin/empresas").set(conToken(admin.token));
    expect(c.body.data[0].usuario.id_usuarios).toEqual(expect.any(String));
    expect(e.body.data[0].usuario.id_usuarios).toEqual(expect.any(String));
  });
});
