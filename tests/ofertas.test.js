const { api, prisma, conToken, registrar, loginAdmin, idHabilidad, crearCandidato, crearEmpresaConOferta } = require("./helpers");

afterAll(() => prisma.$disconnect());

describe("Creación y edición de ofertas", () => {
  test("guarda habilidades, requisitos y tipo de empleo, y normaliza modalidad y pago (payload del frontend)", async () => {
    const e = await registrar("empresa");
    const r = await api().post("/api/ofertas").set(conToken(e.token)).send({
      titulo: "Backend Node",
      descripcion: "API REST",
      requisitos: "2 años de experiencia",
      tipo_empleo: "tiempo_completo",
      ubicacion: "Bogotá",
      modalidad: "Remote",
      pago: "3.500.000",
      habilidades: [{ id_habilidades: await idHabilidad("Node.js"), nivelRequerido: "avanzado", obligatoria: true }],
    });
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({
      requisitos: "2 años de experiencia", tipo_empleo: "tiempo_completo",
      direccion: "Bogotá", modalidad: "remoto", pago: "3500000",
    });
    expect(r.body.data.habilidades_ofertas).toHaveLength(1);
  });

  test("modalidad desconocida se rechaza con 400", async () => {
    const e = await registrar("empresa");
    const r = await api().post("/api/ofertas").set(conToken(e.token)).send({ titulo: "x", descripcion: "y", modalidad: "lunar" });
    expect(r.status).toBe(400);
  });

  test("la empresa dueña puede editar su oferta (antes recibía 403) y reemplazar habilidades", async () => {
    const e = await crearEmpresaConOferta();
    const r = await api().put(`/api/ofertas/${e.oferta.id_ofertas}`).set(conToken(e.token)).send({
      titulo: "Senior", modalidad: "Híbrido", pago: 4000000,
      habilidades: [{ id_habilidades: await idHabilidad("Python"), nivelRequerido: "basico" }],
    });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ titulo: "Senior", modalidad: "hibrido" });
    expect(r.body.data.habilidades_ofertas.map((h) => h.habilidad.nombre)).toEqual(["Python"]);
  });

  test("otra empresa no puede editar, borrar ni cambiar el estado", async () => {
    const e = await crearEmpresaConOferta();
    const otra = await registrar("empresa");
    const id = e.oferta.id_ofertas;
    expect((await api().put(`/api/ofertas/${id}`).set(conToken(otra.token)).send({ titulo: "x" })).status).toBe(403);
    expect((await api().delete(`/api/ofertas/${id}`).set(conToken(otra.token))).status).toBe(403);
    expect((await api().patch(`/api/ofertas/${id}/estado`).set(conToken(otra.token)).send({ estado: "cerrada" })).status).toBe(403);
  });

  test("respeta el máximo de ofertas activas configurado", async () => {
    const admin = await loginAdmin();
    await api().put("/api/admin/config").set(conToken(admin.token)).send({ max_ofertas_activas_empresa: 1 });
    try {
      const e = await crearEmpresaConOferta();
      const r = await api().post("/api/ofertas").set(conToken(e.token)).send({ titulo: "2", descripcion: "d", modalidad: "remoto" });
      expect(r.status).toBe(409);
    } finally {
      await api().post("/api/admin/config/restaurar").set(conToken(admin.token));
    }
  });
});

describe("Búsqueda y filtros", () => {
  let tech, otraTech;
  beforeAll(async () => {
    const sector = await prisma.sectores.findUnique({ where: { nombre: "Tecnología" } });
    tech = await crearEmpresaConOferta([["React", "intermedio", true]], { pago: 2000000, ubicacion: "Valledupar" });
    otraTech = await crearEmpresaConOferta([["Java", "avanzado", true]], { pago: 6000000, ubicacion: "Medellín" });
    // Dos empresas en el mismo sector (antes la segunda recibía P2002 por id_sector @unique)
    for (const e of [tech, otraTech]) {
      const r = await api().put(`/api/empresas/${(await prisma.perfilEmpresa.findUnique({ where: { id_usuarios: e.usuario.id } })).id_empresas}`)
        .set(conToken(e.token)).send({ id_sector: sector.id_sector });
      expect(r.status).toBe(200);
    }
  });

  test("filtro sector por nombre o id responde 200 (antes 500)", async () => {
    const porNombre = await api().get("/api/ofertas?sector=tecnología&limit=100");
    expect(porNombre.status).toBe(200);
    const ids = porNombre.body.data.map((o) => o.id_ofertas);
    expect(ids).toEqual(expect.arrayContaining([tech.oferta.id_ofertas, otraTech.oferta.id_ofertas]));
    const sector = await prisma.sectores.findUnique({ where: { nombre: "Tecnología" } });
    expect((await api().get(`/api/ofertas?sector=${sector.id_sector}`)).status).toBe(200);
    expect((await api().get("/api/ofertas?sector=NoExiste")).body.total).toBe(0);
  });

  test("filtros de salario y ubicación", async () => {
    const r = await api().get("/api/ofertas?pagoMin=5000000&limit=100");
    const ids = r.body.data.map((o) => o.id_ofertas);
    expect(ids).toContain(otraTech.oferta.id_ofertas);
    expect(ids).not.toContain(tech.oferta.id_ofertas);
    const u = await api().get("/api/ofertas?ubicacion=valledupar&limit=100");
    expect(u.body.data.map((o) => o.id_ofertas)).toContain(tech.oferta.id_ofertas);
  });

  test("orden por score para el candidato con sesión", async () => {
    const c = await crearCandidato([["React", "avanzado"]]);
    const r = await api().get("/api/ofertas?orden=score&estado=activa&limit=100").set(conToken(c.token));
    expect(r.status).toBe(200);
    const scores = r.body.data.map((o) => o.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(r.body.data.find((o) => o.id_ofertas === tech.oferta.id_ofertas).score).toBe(100);
  });
});
