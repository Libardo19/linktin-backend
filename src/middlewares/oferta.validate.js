const Joi = require("joi");
const { MODALIDADES, normalizarModalidad, normalizarPago } = require("../utils/oferta.normalizar");

const validate = (schema) => (req, res, next) => {
    const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
    if (error) {
        const errors = error.details.map((d) => d.message);
        return res.status(400).json({ success: false, message: "Error de validación", errors });
    }
    req.body = value;
    next();
};

// Acepta "Remote", "remoto", "Híbrido"... y lo deja en español
const modalidad = Joi.string().custom((valor, helpers) => {
    const n = normalizarModalidad(valor);
    return n || helpers.error("any.only");
}).messages({ "any.only": `La modalidad debe ser: ${MODALIDADES.join(", ")}` });

// Acepta número o texto con el valor ("2.500.000", "$2500000 - 3000000")
const pago = Joi.alternatives(Joi.number(), Joi.string().allow("")).custom((valor, helpers) => {
    const n = normalizarPago(valor);
    if (n !== null && (!(n > 0) || n >= 1e8)) return helpers.error("number.base");
    return n;
}).allow(null).messages({ "number.base": "El pago debe ser un valor numérico positivo" });

const habilidadOfertaSchema = Joi.object({
    id_habilidades: Joi.number().integer().required(),
    nivelRequerido: Joi.string().valid("basico", "intermedio", "avanzado").default("intermedio"),
    obligatoria:    Joi.boolean().default(false),
});

const TIPOS_EMPLEO = ["tiempo_completo", "medio_tiempo", "contrato", "practicas", "freelance"];

const createSchema = Joi.object({
    titulo:       Joi.string().trim().max(200).required().messages({
        "any.required": "El título es obligatorio",
    }),
    descripcion:  Joi.string().trim().required().messages({
        "any.required": "La descripción es obligatoria",
    }),
    requisitos:   Joi.string().allow("").optional(),
    tipo_empleo:  Joi.string().valid(...TIPOS_EMPLEO).optional().allow(""),
    direccion:    Joi.string().max(150).optional().allow(""),
    ubicacion:    Joi.string().max(150).optional().allow(""),
    modalidad:    modalidad.required().messages({ "any.required": "La modalidad es obligatoria" }),
    pago:         pago.optional(),
    fecha_cierre: Joi.date().iso().greater("now").optional().messages({
        "date.greater": "La fecha de cierre debe ser futura",
    }),
    habilidades:  Joi.array().items(habilidadOfertaSchema).unique("id_habilidades").optional().messages({
        "array.unique": "No repitas habilidades en la oferta",
    }),
});

const updateSchema = Joi.object({
    titulo:       Joi.string().trim().max(200).optional(),
    descripcion:  Joi.string().trim().optional(),
    requisitos:   Joi.string().allow("").optional(),
    tipo_empleo:  Joi.string().valid(...TIPOS_EMPLEO).optional().allow(""),
    direccion:    Joi.string().max(150).optional().allow(""),
    ubicacion:    Joi.string().max(150).optional().allow(""),
    modalidad:    modalidad.optional(),
    pago:         pago.optional(),
    fecha_cierre: Joi.date().iso().greater("now").optional().allow(null),
    // Si se envía, reemplaza la lista completa de habilidades requeridas
    habilidades:  Joi.array().items(habilidadOfertaSchema).unique("id_habilidades").optional(),
}).min(1).messages({ "object.min": "Debes enviar al menos un campo para actualizar" });

const estadoSchema = Joi.object({
    estado: Joi.string().valid("activa", "cerrada", "pausada").required().messages({
        "any.only":     "El estado debe ser: activa, cerrada o pausada",
        "any.required": "El estado es obligatorio",
    }),
});

module.exports = {
    validateCreateOferta: validate(createSchema),
    validateUpdateOferta: validate(updateSchema),
    validateEstado:       validate(estadoSchema),
    TIPOS_EMPLEO,
};
