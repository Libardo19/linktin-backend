const OfertaModel   = require("../models/oferta.model");
const EmpresaModel  = require("../models/empresa.model");
const MatchingModel = require("../models/matching.model");
const Configuracion = require("./configuracion.service");
const { calcularScore } = require("../utils/score.helper");
const { notificar } = require("../utils/notificaciones.helper");

// ─── Guards reutilizables (SRP) ───────────────────────────────────────

const soloEmpresa = (usuarioToken) => {
    if (usuarioToken.tipo !== "empresa" && usuarioToken.tipo !== "admin")
        throw { status: 403, message: "Solo las empresas pueden realizar esta acción" };
};

const verificarOferta = async (id_ofertas) => {
    if (!Number.isInteger(id_ofertas)) throw { status: 400, message: "Id de oferta inválido" };
    const oferta = await OfertaModel.findById(id_ofertas);
    if (!oferta) throw { status: 404, message: "Oferta no encontrada" };
    return oferta;
};

const verificarPropietario = async (id_ofertas, usuarioToken) => {
    const oferta = await verificarOferta(id_ofertas);
    if (usuarioToken.tipo !== "admin" && oferta.perfil_empresa?.id_usuarios !== usuarioToken.id)
        throw { status: 403, message: "No tienes permiso para modificar esta oferta" };
    return oferta;
};

// ─── Servicios ────────────────────────────────────────────────────────

/**
 * GET /api/ofertas?estado=activa&modalidad=remoto&sector=Tecnología&ubicacion=Bogotá
 *                 &pagoMin=2000000&pagoMax=5000000&search=node&orden=score&excluirPostuladas=true
 * orden=score y excluirPostuladas solo aplican si quien consulta es un candidato con sesión.
 */
const getAll = async ({ orden, excluirPostuladas, ...query }, usuarioToken) => {
    const esCandidato = usuarioToken?.tipo === "candidato";
    const filtros = { ...query, ...(esCandidato && excluirPostuladas && { excluirUsuario: usuarioToken.id }) };

    if (orden !== "score" || !esCandidato) return OfertaModel.findAll({ ...filtros, incluirDetalle: esCandidato });

    const candidato = await MatchingModel.findCandidatoConHabilidades(usuarioToken.id);
    const habilidades = candidato?.habilidadEmpleados || [];
    const { page, limit, ...resto } = filtros;
    const todas = (await OfertaModel.findAllConHabilidades(resto))
        .map(({ habilidades_ofertas, ...o }) => ({
            ...o,
            habilidades: habilidades_ofertas.map((h) => h.habilidad.nombre),
            score: calcularScore(habilidades, habilidades_ofertas),
        }))
        .sort((a, b) => b.score - a.score);
    const total = todas.length;
    return {
        total, page, limit, totalPages: Math.ceil(total / limit),
        data: todas.slice((page - 1) * limit, page * limit),
    };
};

// GET /api/ofertas/:id
const getById = async (id) => verificarOferta(parseInt(id));

// GET /api/ofertas/mis-ofertas — empresa ve sus propias ofertas
const getMisOfertas = async (usuarioToken) => {
    soloEmpresa(usuarioToken);
    const empresa = await EmpresaModel.findByUsuarioId(usuarioToken.id);
    if (!empresa) throw { status: 404, message: "Perfil de empresa no encontrado" };
    return OfertaModel.findByEmpresa(empresa.id_empresas);
};

const verificarLimiteActivas = async (id_empresas) => {
    const max = await Configuracion.obtener("max_ofertas_activas_empresa");
    if ((await OfertaModel.countActivasEmpresa(id_empresas)) >= max)
        throw { status: 409, message: `Alcanzaste el máximo de ${max} ofertas activas. Cierra o pausa alguna para publicar otra.` };
};

// POST /api/ofertas (el body ya llega normalizado por oferta.validate)
const create = async (usuarioToken, body) => {
    soloEmpresa(usuarioToken);

    const empresa = await EmpresaModel.findByUsuarioId(usuarioToken.id);
    if (!empresa) throw { status: 404, message: "Debes tener un perfil de empresa antes de publicar ofertas" };
    await verificarLimiteActivas(empresa.id_empresas);

    const oferta = await OfertaModel.create({
        id_empresas:  empresa.id_empresas,
        titulo:       body.titulo,
        descripcion:  body.descripcion,
        requisitos:   body.requisitos || null,
        tipo_empleo:  body.tipo_empleo || null,
        direccion:    body.direccion || body.ubicacion || "",
        modalidad:    body.modalidad,
        pago:         body.pago ?? null,
        fecha_cierre: body.fecha_cierre,
        habilidades:  body.habilidades || [],
    });

    OfertaModel.findIdsCandidatos().then((ids) =>
        notificar.nuevaOferta(ids, {
            empresa: empresa.nombre,
            oferta: oferta.titulo,
            ofertaId: oferta.id_ofertas,
        })
    ).catch(console.error);

    return oferta;
};

// PUT /api/ofertas/:id
const update = async (usuarioToken, id, body) => {
    await verificarPropietario(parseInt(id), usuarioToken);
    const { habilidades, ubicacion, ...datos } = body;
    if (ubicacion !== undefined && datos.direccion === undefined) datos.direccion = ubicacion;
    if (datos.tipo_empleo === "") datos.tipo_empleo = null;
    return OfertaModel.update(parseInt(id), datos, habilidades);
};

// DELETE /api/ofertas/:id
const remove = async (usuarioToken, id) => {
    await verificarPropietario(parseInt(id), usuarioToken);
    await OfertaModel.remove(parseInt(id));
    return { message: "Oferta eliminada correctamente" };
};

// PATCH /api/ofertas/:id/estado
const cambiarEstado = async (usuarioToken, id, estado) => {
    const oferta = await verificarPropietario(parseInt(id), usuarioToken);
    if (estado === "activa" && oferta.estado !== "activa")
        await verificarLimiteActivas(oferta.perfil_empresa.id_empresas);
    const resultado = await OfertaModel.cambiarEstado(parseInt(id), estado);

    if (estado === "cerrada" || estado === "pausada") {
    OfertaModel.findIdsCandidatosPendientes(parseInt(id))
        .then((ids) => {
        if (ids.length)
            return notificar.ofertaCerrada(ids, {
            empresa:  oferta.perfil_empresa?.nombre || "La empresa",
            oferta:   oferta.titulo,
            ofertaId: parseInt(id),
            });
        }).catch(console.error);
    }

    return resultado;
};
module.exports = { getAll, getById, getMisOfertas, create, update, remove, cambiarEstado };
