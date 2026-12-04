jest.mock('../../src/config/env.config', () => ({ jwt: { secret: 'qa-local', expiresIn: '1h' } }));
jest.mock('../../src/config/db.config', () => ({
  perfilCandidato: { create: jest.fn() },
  perfilEmpresa: { create: jest.fn() },
}));
jest.mock('../../src/models/auth.model', () => ({ findByEmail: jest.fn(), createUsuario: jest.fn() }));

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const modelo = require('../../src/models/auth.model');
const prisma = require('../../src/config/db.config');
const { register } = require('../../src/services/auth.service');

const candidato = {
  email: 'ana@linktin.test', password: 'Clave12345', tipo: 'candidato',
  profileData: { nombre: 'Ana', apellido: 'Díaz' },
};

beforeEach(() => {
  jest.clearAllMocks();
  modelo.findByEmail.mockResolvedValue(null);
  modelo.createUsuario.mockImplementation(async (usuario) => usuario);
});

test('registra un candidato, guarda el hash y entrega un token con su rol', async () => {
  const { usuario, token } = await register(candidato);
  expect(usuario).toMatchObject({ email: candidato.email, tipo: 'candidato' });
  expect(usuario).not.toHaveProperty('password');
  expect(jwt.verify(token, 'qa-local')).toMatchObject({ id: usuario.id, tipo: 'candidato' });
  expect(prisma.perfilCandidato.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ id_usuarios: usuario.id, nombres: 'Ana', apellidos: 'Díaz' }),
  });
  const guardado = modelo.createUsuario.mock.calls[0][0];
  expect(guardado.password).not.toBe(candidato.password);
  await expect(bcrypt.compare(candidato.password, guardado.password)).resolves.toBe(true);
});

test('rechaza el correo existente con 409 y evita crear otro usuario', async () => {
  modelo.findByEmail.mockResolvedValue({ email: candidato.email });
  await expect(register(candidato)).rejects.toMatchObject({ status: 409 });
  expect(modelo.createUsuario).not.toHaveBeenCalled();
});

test('rechaza un rol fuera de la lista pública con 400', async () => {
  await expect(register({ ...candidato, tipo: 'otro' })).rejects.toMatchObject({ status: 400 });
  expect(modelo.createUsuario).not.toHaveBeenCalled();
});
