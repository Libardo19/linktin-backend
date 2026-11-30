const request = require("supertest");
const app = require("../src/app");
const prisma = require("../src/config/db.config");

let n = 0;
const unico = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

const api = () => request(app);
const conToken = (token) => ({ Authorization: `Bearer ${token}` });

/** Registra un usuario y devuelve { token, usuario, email, password }. */
const registrar = async (tipo, extra = {}) => {
  const email = `${tipo}-${unico()}@linktin.test`;
  const password = "Clave12345";
  const res = await api().post("/api/auth/register").send({ email, password, tipo, nombre: "Ana", apellido: "Diaz", ...extra });
  if (res.status !== 201) throw new Error(`registro ${tipo}: ${res.status} ${JSON.stringify(res.body)}`);
  return { ...res.body.data, email, password };
};

const loginAdmin = async () => {
  const res = await api().post("/api/auth/login").send({ email: "admin@linktin.test", password: "Admin12345" });
  return res.body.data;
};

const idHabilidad = async (nombre) => (await prisma.habilidades.findUnique({ where: { nombre } })).id_habilidades;

/** Candidato con perfil y las habilidades indicadas. */
const crearCandidato = async (habilidades = [["JavaScript", "avanzado"], ["React", "intermedio"]]) => {
  const c = await registrar("candidato");
  const perfil = await prisma.perfilCandidato.findUnique({ where: { id_usuarios: c.usuario.id } });
  for (const [nombre, nivel] of habilidades) {
    const r = await api().post(`/api/candidatos/${perfil.id_candidato}/habilidades`).set(conToken(c.token)).send({ nombre, nivel });
    if (r.status !== 201) throw new Error(`habilidad: ${r.status} ${JSON.stringify(r.body)}`);
  }
  return { ...c, idCandidato: perfil.id_candidato };
};

/** Empresa (el registro ya crea su perfil) con una oferta activa. */
const crearEmpresaConOferta = async (habilidades = [["JavaScript", "intermedio", true]], extraOferta = {}) => {
  const e = await registrar("empresa");
  const body = {
    titulo: "Desarrollador",
    descripcion: "Oferta de prueba",
    modalidad: "remoto",
    habilidades: await Promise.all(habilidades.map(async ([nombre, nivelRequerido, obligatoria]) => ({
      id_habilidades: await idHabilidad(nombre), nivelRequerido, obligatoria,
    }))),
    ...extraOferta,
  };
  const r = await api().post("/api/ofertas").set(conToken(e.token)).send(body);
  if (r.status !== 201) throw new Error(`oferta: ${r.status} ${JSON.stringify(r.body)}`);
  return { ...e, oferta: r.body.data };
};

module.exports = { app, api, prisma, conToken, registrar, loginAdmin, idHabilidad, crearCandidato, crearEmpresaConOferta, unico };
