jest.mock('../../src/models/oferta.model', () => ({
  countActivasEmpresa: jest.fn(),
  create: jest.fn(),
  findIdsCandidatos: jest.fn().mockResolvedValue([]),
}));
jest.mock('../../src/models/empresa.model', () => ({ findByUsuarioId: jest.fn() }));
jest.mock('../../src/models/matching.model', () => ({}));
jest.mock('../../src/services/configuracion.service', () => ({ obtener: jest.fn().mockResolvedValue(3) }));
jest.mock('../../src/utils/notificaciones.helper', () => ({ notificar: { nuevaOferta: jest.fn() } }));

const OfertaModel = require('../../src/models/oferta.model');
const EmpresaModel = require('../../src/models/empresa.model');
const { create } = require('../../src/services/oferta.service');
const empresa = { tipo: 'empresa', id: 'empresa-qa' };
const oferta = { titulo: 'Desarrollador', descripcion: 'Prueba de QA', modalidad: 'remoto' };

beforeEach(() => {
  jest.clearAllMocks();
  EmpresaModel.findByUsuarioId.mockResolvedValue({ id_empresas: 1, nombre: 'Empresa QA' });
  OfertaModel.countActivasEmpresa.mockResolvedValue(0);
  OfertaModel.create.mockResolvedValue({ id_ofertas: 2, ...oferta });
});

test('crea una oferta válida para la empresa', async () => {
  await expect(create(empresa, oferta)).resolves.toMatchObject(oferta);
  expect(OfertaModel.create).toHaveBeenCalledWith(expect.objectContaining({ ...oferta, id_empresas: 1 }));
});

test.each([
  ['rol candidato', { tipo: 'candidato' }, 403],
  ['empresa sin perfil', empresa, 404],
  ['empresa en el límite de activas', empresa, 409],
])('rechaza %s sin guardar la oferta', async (_caso, usuario, status) => {
  if (status === 404) EmpresaModel.findByUsuarioId.mockResolvedValue(null);
  if (status === 409) OfertaModel.countActivasEmpresa.mockResolvedValue(3);
  await expect(create(usuario, oferta)).rejects.toMatchObject({ status });
  expect(OfertaModel.create).not.toHaveBeenCalled();
});
