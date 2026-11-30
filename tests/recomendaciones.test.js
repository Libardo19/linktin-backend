const { api, prisma, conToken, registrar, crearCandidato, crearEmpresaConOferta } = require("./helpers");

afterAll(() => prisma.$disconnect());
afterEach(() => jest.restoreAllMocks());

const respuestaIA = (contenido, ok = true, status = 200) =>
  jest.spyOn(global, "fetch").mockResolvedValue({
    ok, status,
    json: async () => ({ choices: [{ message: { content: contenido } }] }),
    text: async () => "error del proveedor",
  });

describe("C7 — recomendaciones protegidas y robustas", () => {
  test("sin token responde 401 y no llama a la IA", async () => {
    const spy = respuestaIA("{}");
    expect((await api().get("/api/recommendations/abc")).status).toBe(401);
    expect(spy).not.toHaveBeenCalled();
  });

  test("un candidato no puede pedir las recomendaciones de otro, ni una empresa", async () => {
    const spy = respuestaIA("{}");
    const a = await crearCandidato();
    const b = await crearCandidato();
    expect((await api().get(`/api/recommendations/${b.usuario.id}`).set(conToken(a.token))).status).toBe(403);
    const e = await registrar("empresa");
    expect((await api().get(`/api/recommendations/${e.usuario.id}`).set(conToken(e.token))).status).toBe(403);
    expect(spy).not.toHaveBeenCalled();
  });

  test("devuelve solo ofertas reales y en el formato que lee el frontend", async () => {
    const e = await crearEmpresaConOferta();
    const c = await crearCandidato();
    respuestaIA(`Claro: {"recomendaciones":[{"id_oferta":${e.oferta.id_ofertas},"score_match":90},{"id_oferta":999999,"score_match":80}]}`);
    const r = await api().get(`/api/recommendations/${c.usuario.id}`).set(conToken(c.token));
    expect(r.status).toBe(200);
    expect(r.body.recomendaciones).toEqual([{ id_oferta: e.oferta.id_ofertas, score_match: 90 }]);
  });

  test("si el proveedor falla responde 502 sin exponer el stack", async () => {
    const c = await crearCandidato();
    await crearEmpresaConOferta();
    respuestaIA("", false, 500);
    const r = await api().get(`/api/recommendations/${c.usuario.id}`).set(conToken(c.token));
    expect(r.status).toBe(502);
    expect(r.body).toEqual({ success: false, message: expect.any(String) });
    expect(JSON.stringify(r.body)).not.toMatch(/stack|at .*\.js/);
  });

  test("un admin consultando un usuario sin perfil de candidato recibe 404 (antes TypeError 500)", async () => {
    const { loginAdmin } = require("./helpers");
    const admin = await loginAdmin();
    const e = await registrar("empresa");
    respuestaIA("{}");
    const r = await api().get(`/api/recommendations/${e.usuario.id}`).set(conToken(admin.token));
    expect(r.status).toBe(404);
  });

  test("limita las peticiones por usuario (429)", async () => {
    const c = await crearCandidato();
    respuestaIA('{"recomendaciones":[]}');
    const codigos = [];
    for (let i = 0; i < 4; i++) codigos.push((await api().get(`/api/recommendations/${c.usuario.id}`).set(conToken(c.token))).status);
    expect(codigos).toEqual([200, 200, 200, 429]); // IA_RATE_LIMIT=3 en tests
  });
});
