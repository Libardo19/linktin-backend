const { createServer } = require("http");
const { Server } = require("socket.io");
const { io: ioc } = require("socket.io-client");
const { app, api, prisma, conToken, registrar, crearCandidato, crearEmpresaConOferta } = require("./helpers");

let server, url;
const clientes = [];

beforeAll(async () => {
  server = createServer(app);
  const io = new Server(server);
  global.io = io;
  require("../src/services/chat.service")(io);
  await new Promise((r) => server.listen(0, r));
  url = `http://localhost:${server.address().port}`;
});

afterAll(async () => {
  clientes.forEach((s) => s.disconnect());
  global.io.close();
  await new Promise((r) => server.close(r));
  await prisma.$disconnect();
});

const conectar = (token) =>
  new Promise((resolve, reject) => {
    const s = ioc(url, { auth: { token }, transports: ["websocket"], forceNew: true });
    clientes.push(s);
    s.on("connect", () => resolve(s));
    s.on("connect_error", reject);
  });

const emitir = (s, evento, datos) => new Promise((r) => s.emit(evento, datos, r));
const esperar = (s, evento, ms = 3000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout esperando ${evento}`)), ms);
    s.once(evento, (...a) => { clearTimeout(t); resolve(a); });
  });

/** Candidato y empresa con match aceptado → la conversación se crea automáticamente. */
const parConConversacion = async () => {
  const e = await crearEmpresaConOferta();
  const c = await crearCandidato();
  const id = (await api().post(`/api/matches/like/${e.oferta.id_ofertas}`).set(conToken(c.token)).send({})).body.data.id_match;
  await api().patch(`/api/matches/${id}/aceptar`).set(conToken(e.token));
  const conv = await prisma.conversacion.findFirst({
    where: { AND: [{ participantes: { some: { id_usuarios: c.usuario.id } } }, { participantes: { some: { id_usuarios: e.usuario.id } } }] },
  });
  return { e, c, conv };
};

describe("C6 — WebSocket con autorización por conversación", () => {
  test("un tercero no puede unirse, leer ni escribir en una conversación ajena", async () => {
    const { c, conv } = await parConConversacion();
    await prisma.mensajes.create({ data: { conversacionId: conv.id, id_usuario: c.usuario.id, contenido: "secreto" } });

    const intruso = await registrar("candidato");
    const s = await conectar(intruso.token);
    let recibioHistorial = false;
    s.on("historial_mensajes", () => { recibioHistorial = true; });

    const unirse = await emitir(s, "unirse_conversacion", conv.id);
    expect(unirse).toEqual({ ok: false, message: "No perteneces a esta conversación" });
    const enviar = await emitir(s, "enviar_mensaje", { conversacionId: conv.id, contenido: "hola" });
    expect(enviar.ok).toBe(false);
    expect(recibioHistorial).toBe(false);
    expect(await prisma.mensajes.count({ where: { conversacionId: conv.id, id_usuario: intruso.usuario.id } })).toBe(0);
  });

  test("los participantes reciben historial, mensajes en tiempo real y confirmación de lectura", async () => {
    const { c, e, conv } = await parConConversacion();
    const sc = await conectar(c.token);
    const se = await conectar(e.token);

    const hist = esperar(sc, "historial_mensajes");
    expect((await emitir(sc, "unirse_conversacion", conv.id)).ok).toBe(true);
    expect((await hist)[0]).toEqual([]);
    await emitir(se, "unirse_conversacion", conv.id);

    const llega = esperar(se, "nuevo_mensaje");
    const r = await emitir(sc, "enviar_mensaje", { conversacionId: conv.id, contenido: "  Hola empresa  " });
    expect(r.ok).toBe(true);
    const [mensaje] = await llega;
    expect(mensaje).toMatchObject({ contenido: "Hola empresa", id_usuario: c.usuario.id, leido: false });

    const leidos = esperar(sc, "mensajes_leidos");
    expect((await emitir(se, "marcar_leidos", { conversacionId: conv.id })).actualizados).toBe(1);
    expect((await leidos)[0]).toEqual({ conversacionId: conv.id, por: e.usuario.id });
    expect((await prisma.mensajes.findUnique({ where: { id_mensajes: mensaje.id_mensajes } })).leido).toBe(true);
  });

  test("un socket sin token o con token inválido no se conecta", async () => {
    await expect(conectar(undefined)).rejects.toThrow("No autorizado");
    await expect(conectar("token-falso")).rejects.toThrow("Token inválido");
  });
});

describe("API REST del chat", () => {
  test("no se puede abrir conversación sin match aceptado, ni consigo mismo, ni con usuarios inexistentes", async () => {
    const c = await registrar("candidato");
    const e = await registrar("empresa");
    const sinMatch = await api().post("/api/chat/conversacion").set(conToken(c.token)).send({ otroUsuarioId: e.usuario.id });
    expect(sinMatch.status).toBe(403);
    expect(sinMatch.body).toEqual({ success: false, message: expect.any(String) });
    expect((await api().post("/api/chat/conversacion").set(conToken(c.token)).send({ otroUsuarioId: c.usuario.id })).status).toBe(400);
    expect((await api().post("/api/chat/conversacion").set(conToken(c.token)).send({ otroUsuarioId: "noexiste1" })).status).toBe(404);
    expect((await api().post("/api/chat/conversacion").set(conToken(c.token)).send({})).status).toBe(400);
  });

  test("con match aceptado devuelve la conversación existente", async () => {
    const { c, e, conv } = await parConConversacion();
    const r = await api().post("/api/chat/conversacion").set(conToken(c.token)).send({ otroUsuarioId: e.usuario.id });
    expect(r.status).toBe(200);
    expect(r.body.data.id).toBe(conv.id);
  });

  test("historial paginado, contador de no leídos y marcar como leídos", async () => {
    const { c, e, conv } = await parConConversacion();
    for (let i = 1; i <= 35; i++)
      await prisma.mensajes.create({ data: { conversacionId: conv.id, id_usuario: c.usuario.id, contenido: `m${i}` } });

    const lista = await api().get("/api/chat/conversaciones").set(conToken(e.token));
    expect(lista.body.data.find((x) => x.id === conv.id).noLeidos).toBe(35);

    const p1 = await api().get(`/api/chat/conversaciones/${conv.id}/mensajes`).set(conToken(e.token));
    expect(p1.body.mensajes).toHaveLength(30);
    expect(p1.body.hayMas).toBe(true);
    expect(p1.body.mensajes.at(-1).contenido).toBe("m35");
    const p2 = await api().get(`/api/chat/conversaciones/${conv.id}/mensajes?antesDe=${p1.body.mensajes[0].id_mensajes}`).set(conToken(e.token));
    expect(p2.body.mensajes.map((m) => m.contenido)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
    expect(p2.body.hayMas).toBe(false);

    const tercero = await registrar("empresa");
    expect((await api().get(`/api/chat/conversaciones/${conv.id}/mensajes`).set(conToken(tercero.token))).status).toBe(403);

    expect((await api().patch(`/api/chat/conversaciones/${conv.id}/leer`).set(conToken(e.token))).body.actualizados).toBe(35);
    const despues = await api().get("/api/chat/conversaciones").set(conToken(e.token));
    expect(despues.body.data.find((x) => x.id === conv.id).noLeidos).toBe(0);
  });
});
