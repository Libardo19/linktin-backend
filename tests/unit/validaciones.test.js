const { validateRegister } = require('../../src/middlewares/validate.middleware');
const { validateCreateOferta, validateUpdateOferta } = require('../../src/middlewares/oferta.validate');

function validar(middleware, body) {
  const req = { body };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  middleware(req, res, next);
  return { req, res, next };
}

const candidato = { email: 'ana@linktin.test', password: 'Clave12345', tipo: 'candidato', nombre: 'Ana' };
const oferta = { titulo: 'Desarrollador', descripcion: 'Prueba de QA', modalidad: 'remoto' };

test.each(['candidato', 'empresa'])('acepta el registro válido de %s', (tipo) => {
  expect(validar(validateRegister, { ...candidato, tipo }).next).toHaveBeenCalledTimes(1);
});

test.each([
  ['campos vacíos', {}],
  ['nulo', null],
  ['correo inválido', { ...candidato, email: 'ana' }],
  ['contraseña inválida', { ...candidato, password: 'abc' }],
  ['rol no permitido', { ...candidato, tipo: 'admin' }],
])('rechaza el registro con %s', (_caso, body) => {
  const { res, next } = validar(validateRegister, body);
  expect(res.status).toHaveBeenCalledWith(400);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
  expect(next).not.toHaveBeenCalled();
});

test('normaliza el título, la modalidad y el pago de una oferta', () => {
  const { req, next } = validar(validateCreateOferta, { ...oferta, titulo: '  Desarrollador ', modalidad: 'Remote', pago: '2.500.000' });
  expect(next).toHaveBeenCalledTimes(1);
  expect(req.body).toMatchObject({ ...oferta, pago: 2500000 });
});

test.each([
  ['título vacío', { titulo: '   ' }],
  ['título demasiado largo', { titulo: 'x'.repeat(201) }],
  ['descripción vacía', { descripcion: '' }],
  ['modalidad inválida', { modalidad: 'otro' }],
  ['habilidades repetidas', { habilidades: [{ id_habilidades: 1 }, { id_habilidades: 1 }] }],
])('rechaza una oferta con %s', (_caso, campos) => {
  const { res, next } = validar(validateCreateOferta, { ...oferta, ...campos });
  expect(res.status).toHaveBeenCalledWith(400);
  expect(next).not.toHaveBeenCalled();
});

test('rechaza una actualización vacía', () => {
  expect(validar(validateUpdateOferta, {}).res.status).toHaveBeenCalledWith(400);
});
