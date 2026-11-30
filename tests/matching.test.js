const { api, prisma, conToken, loginAdmin, crearCandidato, crearEmpresaConOferta } = require("./helpers");

afterAll(() => prisma.$disconnect());

const postular = (c, idOferta) => api().post(`/api/matches/like/${idOferta}`).set(conToken(c.token)).send({});

describe("C4 — solo la empresa dueña responde un match", () => {
  test("otra empresa recibe 403 y el match no cambia; la dueña sí puede aceptar", async () => {
    const duena = await crearEmpresaConOferta();
    const otra = await crearEmpresaConOferta();
    const c = await crearCandidato();
    const like = await postular(c, duena.oferta.id_ofertas);
    expect(like.status).toBe(201);
    const id = like.body.data.id_match;

    for (const accion of ["aceptar", "rechazar"]) {
      const r = await api().patch(`/api/matches/${id}/${accion}`).set(conToken(otra.token));
      expect(r.status).toBe(403);
    }
    expect((await prisma.matches.findUnique({ where: { id_match: id } })).estadoEmpresa).toBe("pendiente");
    expect(await prisma.conversacion.count({ where: { participantes: { some: { id_usuarios: otra.usuario.id } } } })).toBe(0);

    const ok = await api().patch(`/api/matches/${id}/aceptar`).set(conToken(duena.token));
    expect(ok.status).toBe(200);
    expect(ok.body.data.estadoEmpresa).toBe("aceptado");
  });
});

describe("C5 — retirar una postulación cambia el estado del candidato", () => {
  test("estadoUsuario pasa a rechazado, desaparece de ambos feeds y se notifica a la empresa", async () => {
    const e = await crearEmpresaConOferta();
    const c = await crearCandidato();
    const id = (await postular(c, e.oferta.id_ofertas)).body.data.id_match;

    const r = await api().patch(`/api/matches/${id}/retirar`).set(conToken(c.token));
    expect(r.status).toBe(200);
    const m = await prisma.matches.findUnique({ where: { id_match: id } });
    expect(m).toMatchObject({ estadoUsuario: "rechazado", estadoEmpresa: "pendiente" });

    const feedC = await api().get("/api/matches/mis-postulaciones").set(conToken(c.token));
    expect(feedC.body.data.map((x) => x.id_match)).not.toContain(id);
    const feedE = await api().get(`/api/matches/oferta/${e.oferta.id_ofertas}/candidatos`).set(conToken(e.token));
    expect(feedE.body.data.map((x) => x.id_match)).not.toContain(id);
    const todos = await api().get("/api/matches/empresa/candidatos").set(conToken(e.token));
    expect(todos.body.data.map((x) => x.id_match)).not.toContain(id);

    const notif = await prisma.notificaciones.findFirst({ where: { id_usuario: e.usuario.id, tipo: "match_retirado" } });
    expect(notif.payload).toMatchObject({ matchId: id, oferta: "Desarrollador" });

    // La empresa ya no puede aceptar una postulación retirada
    expect((await api().patch(`/api/matches/${id}/aceptar`).set(conToken(e.token))).status).toBe(409);
  });

  test("no se puede retirar una postulación ya aceptada", async () => {
    const e = await crearEmpresaConOferta();
    const c = await crearCandidato();
    const id = (await postular(c, e.oferta.id_ofertas)).body.data.id_match;
    await api().patch(`/api/matches/${id}/aceptar`).set(conToken(e.token));
    expect((await api().patch(`/api/matches/${id}/retirar`).set(conToken(c.token))).status).toBe(409);
  });
});

describe("Descartar (swipe a la izquierda) se persiste", () => {
  test("la oferta descartada no vuelve a aparecer y la empresa no la ve; luego puede postularse", async () => {
    const e = await crearEmpresaConOferta();
    const c = await crearCandidato();
    const d = await api().post(`/api/matches/descartar/${e.oferta.id_ofertas}`).set(conToken(c.token));
    expect(d.status).toBe(201);
    expect(d.body.data.estadoUsuario).toBe("rechazado");

    const lista = await api().get("/api/ofertas?estado=activa&excluirPostuladas=true&limit=100").set(conToken(c.token));
    expect(lista.body.data.map((o) => o.id_ofertas)).not.toContain(e.oferta.id_ofertas);
    const feedE = await api().get(`/api/matches/oferta/${e.oferta.id_ofertas}/candidatos`).set(conToken(e.token));
    expect(feedE.body.total).toBe(0);
    expect(await prisma.notificaciones.count({ where: { id_usuario: e.usuario.id, tipo: "nuevo_match" } })).toBe(0);

    expect((await api().post(`/api/matches/descartar/${e.oferta.id_ofertas}`).set(conToken(c.token))).status).toBe(409);
    const like = await postular(c, e.oferta.id_ofertas);
    expect(like.status).toBe(201);
    expect(like.body.data.estadoUsuario).toBe("aceptado");
    expect((await postular(c, e.oferta.id_ofertas)).status).toBe(409);
  });

  test("una empresa no puede descartar", async () => {
    const e = await crearEmpresaConOferta();
    expect((await api().post(`/api/matches/descartar/${e.oferta.id_ofertas}`).set(conToken(e.token))).status).toBe(403);
  });
});

describe("Score de compatibilidad", () => {
  test("se calcula en el backend y se ignora un score fuera de rango enviado por el cliente", async () => {
    const e = await crearEmpresaConOferta([["JavaScript", "intermedio", true], ["Docker", "intermedio", false]]);
    const c = await crearCandidato([["JavaScript", "avanzado"]]);
    const r = await api().post(`/api/matches/like/${e.oferta.id_ofertas}`).set(conToken(c.token)).send({ score_match: 9999 });
    expect(r.status).toBe(201);
    expect(Number(r.body.data.compatibilidad)).toBeCloseTo(66.67, 1);
  });
});

describe("Límite diario de postulaciones (configuración del admin)", () => {
  test("al alcanzar el máximo responde 429", async () => {
    const admin = await loginAdmin();
    await api().put("/api/admin/config").set(conToken(admin.token)).send({ max_postulaciones_dia: 1 });
    try {
      const c = await crearCandidato();
      const e1 = await crearEmpresaConOferta();
      const e2 = await crearEmpresaConOferta();
      expect((await postular(c, e1.oferta.id_ofertas)).status).toBe(201);
      expect((await postular(c, e2.oferta.id_ofertas)).status).toBe(429);
    } finally {
      await api().post("/api/admin/config/restaurar").set(conToken(admin.token));
    }
  });
});

describe("Detalle de un match", () => {
  test("lo ven el candidato y la empresa dueña; un tercero recibe 403", async () => {
    const e = await crearEmpresaConOferta();
    const c = await crearCandidato();
    const id = (await postular(c, e.oferta.id_ofertas)).body.data.id_match;
    const vc = await api().get(`/api/matches/${id}`).set(conToken(c.token));
    expect(vc.status).toBe(200);
    expect(vc.body.data.oferta.titulo).toBe("Desarrollador");
    expect(vc.body.data.usuario.perfil_candidato.hoja_vida).toBeUndefined();
    const ve = await api().get(`/api/matches/${id}`).set(conToken(e.token));
    expect(ve.body.data.usuario.perfil_candidato.habilidadEmpleados).toHaveLength(2);
    const otro = await crearCandidato();
    expect((await api().get(`/api/matches/${id}`).set(conToken(otro.token))).status).toBe(403);
    expect((await api().get("/api/matches/mis-postulaciones").set(conToken(c.token))).status).toBe(200);
  });
});
