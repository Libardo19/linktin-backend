const prisma = require("../config/db.config");

// ─── Selectores reutilizables (SRP + DRY) ─────────────────────────────
const OFERTA_BASICA = {
    id_ofertas:       true,
    titulo:           true,
    modalidad:        true,
    direccion:        true,
    tipo_empleo:      true,
    pago:             true,
    estado:           true,
    fecha_publicacion: true,
    fecha_cierre:     true,
    perfil_empresa: {
        select: { id_empresas: true, id_usuarios: true, nombre: true, logo_url: true, ubicacion: true,
            sector: { select: { nombre: true } },
        },
    },
};

const OFERTA_CON_POSTULACIONES = {
    ...OFERTA_BASICA,
    _count: {
        select: { matches: true }
    },
    habilidades_ofertas: {
        select: {
            habilidad: { select: { nombre: true } },
        },
    },
};

const OFERTA_COMPLETA = {
    ...OFERTA_BASICA,
    descripcion: true,
    requisitos:  true,
    _count: { select: { matches: true } },
    habilidades_ofertas: {
        select: {
        id_habiOfertas:  true,
        nivelRequerido:  true,
        obligatoria:     true,
        habilidad: { select: { id_habilidades: true, nombre: true, categoria: true } },
        },
    },
};

// ─── Helpers de filtro (OCP — agregar filtros sin modificar findAll) ───
// sector: id numérico o nombre; ubicacion: busca en la dirección de la oferta y la ubicación de la empresa;
// pagoMin/pagoMax: rango de salario; excluirUsuario: oculta ofertas a las que ese candidato ya respondió.
const buildWhere = ({ estado, modalidad, sector, search, ubicacion, pagoMin, pagoMax, excluirUsuario }) => {
    const where = { AND: [] };
    if (estado)    where.estado    = estado;
    if (modalidad) where.modalidad = modalidad;
    if (sector) {
        where.perfil_empresa = /^\d+$/.test(String(sector))
            ? { id_sector: parseInt(sector) }
            : { sector: { nombre: { equals: String(sector), mode: "insensitive" } } };
    }
    if (search) where.AND.push({ OR: [
        { titulo:      { contains: search, mode: "insensitive" } },
        { descripcion: { contains: search, mode: "insensitive" } },
    ] });
    if (ubicacion) where.AND.push({ OR: [
        { direccion: { contains: ubicacion, mode: "insensitive" } },
        { perfil_empresa: { ubicacion: { contains: ubicacion, mode: "insensitive" } } },
    ] });
    if (pagoMin !== undefined || pagoMax !== undefined) {
        where.pago = {
            ...(pagoMin !== undefined && { gte: pagoMin }),
            ...(pagoMax !== undefined && { lte: pagoMax }),
        };
    }
    if (excluirUsuario) where.matches = { none: { id_usuarios: excluirUsuario } };
    if (!where.AND.length) delete where.AND;
    return where;
};

// ─── Queries ──────────────────────────────────────────────────────────

// Todas las ofertas que cumplen los filtros, con sus habilidades (para ordenar por score)
const findAllConHabilidades = async (filtros) =>
    prisma.ofertas.findMany({
        where: buildWhere(filtros),
        select: { ...OFERTA_BASICA, habilidades_ofertas: OFERTA_COMPLETA.habilidades_ofertas },
        orderBy: { fecha_publicacion: "desc" },
    });

const countActivasEmpresa = async (id_empresas) =>
    prisma.ofertas.count({ where: { id_empresas, estado: "activa" } });

// Listado con filtros + paginación
const findAll = async ({ page = 1, limit = 10, incluirDetalle = false, ...filtros }) => {
    const where  = buildWhere(filtros);
    const skip   = (page - 1) * limit;
    const [total, data] = await Promise.all([
        prisma.ofertas.count({ where }),
        prisma.ofertas.findMany({
        where,
        select:  incluirDetalle ? OFERTA_COMPLETA : OFERTA_BASICA,
        orderBy: { fecha_publicacion: "desc" },
        skip,
        take: limit,
        }),
    ]);
    return { total, page, limit, totalPages: Math.ceil(total / limit), data };
};

const findById = async (id_ofertas) =>
    prisma.ofertas.findUnique({ where: { id_ofertas }, select: OFERTA_COMPLETA });

const findByEmpresa = async (id_empresas) =>
    prisma.ofertas.findMany({
        where:   { id_empresas },
        select:  OFERTA_CON_POSTULACIONES,
        orderBy: { fecha_publicacion: "desc" },
    });

const create = async ({ id_empresas, titulo, descripcion, requisitos, tipo_empleo, direccion, modalidad, pago, fecha_cierre, habilidades }) =>
    prisma.ofertas.create({
        data: {
        id_empresas, titulo, descripcion, requisitos, tipo_empleo, direccion, modalidad, pago, fecha_cierre,
        estado: "activa",
        // Crea las habilidades requeridas en la misma transacción
        habilidades_ofertas: {
            create: habilidades.map(({ id_habilidades, nivelRequerido, obligatoria }) => ({
            id_habilidades, nivelRequerido, obligatoria: obligatoria ?? false,
            })),
        },
        },
        select: OFERTA_COMPLETA,
    });

// Si llega `habilidades`, reemplaza la lista completa en la misma transacción
const update = async (id_ofertas, data, habilidades) =>
    prisma.ofertas.update({
        where: { id_ofertas },
        data: {
            ...data,
            ...(habilidades && {
                habilidades_ofertas: {
                    deleteMany: {},
                    create: habilidades.map(({ id_habilidades, nivelRequerido, obligatoria }) => ({
                        id_habilidades, nivelRequerido, obligatoria: obligatoria ?? false,
                    })),
                },
            }),
        },
        select: OFERTA_COMPLETA,
    });

const remove = async (id_ofertas) =>
    prisma.ofertas.delete({ where: { id_ofertas } });

const cambiarEstado = async (id_ofertas, estado) =>
    prisma.ofertas.update({ where: { id_ofertas }, data: { estado }, select: OFERTA_BASICA });

const findIdsCandidatos = async () => {
    const candidatos = await prisma.perfilCandidato.findMany({
    select: { id_usuarios: true },
    });
    return candidatos.map((c) => c.id_usuarios);
};

const findIdsCandidatosPendientes = async (id_ofertas) => {
    const matches = await prisma.matches.findMany({
    where:  { id_ofertas, estadoEmpresa: "pendiente" },
    select: { id_usuarios: true },
    });
    return matches.map((m) => m.id_usuarios);
};

const findAllActive = async () =>
    prisma.ofertas.findMany({
        where: { estado: "activa" },
        select: OFERTA_COMPLETA,
    });

module.exports = { findAll, findAllConHabilidades, countActivasEmpresa, findById, findByEmpresa, create, update, remove, cambiarEstado, findIdsCandidatos, findIdsCandidatosPendientes, findAllActive };