const { createServer } = require('node:http');
const request = require('supertest');
const { Server } = require('socket.io');
const { io: conectar } = require('socket.io-client');
const { app, api, prisma, conToken, crearCandidato, crearEmpresaConOferta } = require('../helpers');
const configurarChat = require('../../src/services/chat.service');

test('cliente HTTP → API → WebSocket → PostgreSQL → historial REST', async () => {
  const candidato = await crearCandidato();
  const { oferta, ...empresa } = await crearEmpresaConOferta();
  const postulacion = await api().post('/api/matches/like/' + oferta.id_ofertas).set(conToken(candidato.token)).send({}).expect(201);
  await api().patch('/api/matches/' + postulacion.body.data.id_match + '/aceptar').set(conToken(empresa.token)).expect(200);
  const server = createServer(app);
  const io = new Server(server);
  configurarChat(io);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const cliente = conectar('http://127.0.0.1:' + server.address().port, {
    auth: { token: candidato.token }, transports: ['websocket'], reconnection: false,
  });

  try {
    await new Promise((resolve, reject) => {
      cliente.once('connect', resolve);
      cliente.once('connect_error', reject);
    });
    const conversacion = await request(server).post('/api/chat/conversacion').set(conToken(candidato.token))
      .send({ otroUsuarioId: empresa.usuario.id }).expect(200);
    const id = conversacion.body.data.id;
    expect(await cliente.timeout(5000).emitWithAck('unirse_conversacion', id)).toMatchObject({ ok: true });
    const recibido = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket no emitió el mensaje')), 5000);
      cliente.once('nuevo_mensaje', (mensaje) => { clearTimeout(timer); resolve(mensaje); });
    });
    const contenido = 'Mensaje de integración: tildes, ñ y 123';
    const [mensaje, confirmacion] = await Promise.all([
      recibido, cliente.timeout(5000).emitWithAck('enviar_mensaje', { conversacionId: id, contenido }),
    ]);
    expect(confirmacion.ok).toBe(true);
    const persistido = await prisma.mensajes.findUnique({ where: { id_mensajes: mensaje.id_mensajes } });
    expect(persistido).toMatchObject({ contenido, id_usuario: candidato.usuario.id });
    const historial = await request(server).get('/api/chat/conversaciones/' + id + '/mensajes').set(conToken(empresa.token)).expect(200);
    expect(historial.body.mensajes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id_mensajes: mensaje.id_mensajes, contenido, id_usuario: candidato.usuario.id }),
    ]));
  } finally {
    cliente.disconnect();
    await io.close();
  }
});

afterAll(() => prisma.$disconnect());
