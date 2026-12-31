const { z } = require('zod');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHARE_TOKEN_RE = /^[a-f0-9]{48}$/;

function isUuid(val) {
  return typeof val === 'string' && UUID_RE.test(val);
}

function isValidShareToken(val) {
  return typeof val === 'string' && SHARE_TOKEN_RE.test(val);
}

function formatZodIssues(zodError) {
  return (zodError.issues || []).map((issue) => ({
    path: issue.path.join('.'),
    code: issue.code,
    message: issue.message,
  }));
}

function validateBody(schema, { errorCode = 'VALIDATION_ERROR' } = {}) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: errorCode,
        issues: formatZodIssues(parsed.error),
      });
    }
    req.body = parsed.data;
    return next();
  };
}

function validateUuidParam(paramName, errorCode) {
  return (req, res, next) => {
    if (!isUuid(req.params[paramName])) {
      return res.status(400).json({ error: errorCode });
    }
    return next();
  };
}

// Reusable strict sub-schemas
const uuidSchema = z.string().regex(UUID_RE, 'Must be a valid UUID');

const openingSchema = z
  .object({
    id: z.string().min(1).max(100),
    kind: z.enum(['door', 'window']),
    wall: z.enum(['north', 'south', 'east', 'west']),
    offset: z.number().finite().min(0),
    width: z.number().finite().positive(),
    swing_clearance: z.number().finite().min(0).optional(),
  })
  .strict();

const roomDimensionsSchema = z
  .object({
    unit: z.enum(['feet', 'metres']).optional(),
    length: z.number().finite().positive(),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
  })
  .strict();

const furnitureItemSchema = z
  .object({
    id: z.string().min(1).max(100),
    name: z.string().min(1).max(200),
    category: z.string().min(1).max(100),
    x: z.number().finite().min(0),
    y: z.number().finite().min(0),
    width: z.number().finite().positive(),
    depth: z.number().finite().positive(),
    height: z.number().finite().positive(),
    rotation_deg: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
    material: z.string().max(120).nullable().optional(),
    colour: z.string().max(120).nullable().optional(),
  })
  .strict();

const preferencesSchema = z
  .object({
    theme: z.string().max(120).optional(),
    wall_finish: z.string().max(200).optional(),
    floor_material: z.string().max(200).optional(),
    wood_laminate: z.string().max(200).optional(),
    fabric: z.string().max(200).optional(),
    pop_ceiling: z.string().max(200).optional(),
    lighting_setup: z.string().max(200).optional(),
    pooja_corner: z.boolean().optional(),
    budget_note: z.string().max(300).nullable().optional(),
    avoid: z.array(z.string().max(120)).max(50).optional(),
  })
  .strict();

const layout2dSchema = z
  .object({
    room: roomDimensionsSchema.optional(),
    openings: z.array(openingSchema).max(50).optional(),
    furniture: z.array(furnitureItemSchema).min(1).max(100),
    preferences: preferencesSchema.nullable().optional(),
    min_walkway: z.number().finite().positive().optional(),
  })
  .strict();

// Route body schemas (all .strict() to reject unknown fields)
const registerSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    email: z.string().trim().email().max(254),
    password: z.string(),
    role: z.string().optional(),
    organisationName: z.string().trim().max(200).nullable().optional(),
  })
  .strict();

const loginSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1),
  })
  .strict();

const createProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    unitSystem: z.enum(['feet', 'metres']).optional(),
  })
  .strict();

const createRoomSchema = z
  .object({
    projectId: uuidSchema,
    name: z.string().trim().min(1).max(200),
    roomType: z.string().trim().min(1).max(100),
    length: z.number().finite(),
    width: z.number().finite(),
    height: z.number().finite(),
    doors: z.array(openingSchema).max(25).optional(),
    windows: z.array(openingSchema).max(25).optional(),
  })
  .strict();

const confirmRoomFeaturesSchema = z
  .object({
    length: z.number().finite().nullable().optional(),
    width: z.number().finite().nullable().optional(),
    height: z.number().finite().nullable().optional(),
    doors: z.array(openingSchema).max(25).optional(),
    windows: z.array(openingSchema).max(25).optional(),
  })
  .strict();

const createSessionSchema = z
  .object({
    roomId: uuidSchema,
    preferences: preferencesSchema.optional(),
  })
  .strict();

const updatePreferencesSchema = z
  .object({
    preferences: preferencesSchema,
  })
  .strict();

const createVersionSchema = z
  .object({
    layout2d: layout2dSchema,
    parentVersionId: uuidSchema.nullable().optional(),
    modelVersion: z.string().max(100).nullable().optional(),
    promptVersion: z.string().max(50).nullable().optional(),
  })
  .strict();

const generateLayoutSchema = z
  .object({
    useMock: z.boolean().optional(),
  })
  .strict();

const reviseTextSchema = z
  .object({
    instruction: z.string().trim().min(2).max(500),
    useMock: z.boolean().optional(),
  })
  .strict();

const reviseLayoutSchema = z
  .object({
    layout2d: layout2dSchema,
    changeNote: z.string().max(500).nullable().optional(),
  })
  .strict();

const queueRenderSchema = z
  .object({
    versionId: uuidSchema,
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

const createShareSchema = z
  .object({
    sessionId: uuidSchema,
    versionId: uuidSchema,
    expiresInHours: z.number().finite().positive().max(8760).nullable().optional(),
  })
  .strict();

const uploadRoomSchema = z
  .object({
    kind: z.enum(['floor_plan', 'photo']),
    mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
    dataBase64: z.string().min(1),
  })
  .strict();

const createCatalogueSchema = z
  .object({
    category: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(200),
    theme: z.string().max(120).nullable().optional(),
    dimensions: z
      .object({
        width: z.number().finite().positive(),
        depth: z.number().finite().positive(),
        height: z.number().finite().positive(),
      })
      .strict()
      .nullable()
      .optional(),
    assetKey: z.string().max(300).nullable().optional(),
    licenceType: z.string().max(120).nullable().optional(),
    priceBand: z.string().max(120).nullable().optional(),
  })
  .strict();

const updateOrgLimitsSchema = z
  .object({
    tokenLimit: z.number().int().min(0).nullable().optional(),
    isActive: z.boolean().nullable().optional(),
  })
  .strict();

const catalogueApprovalSchema = z
  .object({
    approvalStatus: z.enum(['approved', 'rejected']),
  })
  .strict();

module.exports = {
  UUID_RE,
  SHARE_TOKEN_RE,
  isUuid,
  isValidShareToken,
  validateBody,
  validateUuidParam,
  registerSchema,
  loginSchema,
  createProjectSchema,
  createRoomSchema,
  confirmRoomFeaturesSchema,
  createSessionSchema,
  updatePreferencesSchema,
  createVersionSchema,
  generateLayoutSchema,
  reviseTextSchema,
  reviseLayoutSchema,
  queueRenderSchema,
  createShareSchema,
  uploadRoomSchema,
  createCatalogueSchema,
  updateOrgLimitsSchema,
  catalogueApprovalSchema,
};
