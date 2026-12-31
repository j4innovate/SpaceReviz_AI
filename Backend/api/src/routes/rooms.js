const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const {
  validateBody,
  validateUuidParam,
  createRoomSchema,
  confirmRoomFeaturesSchema,
} = require('../utils/validation');

const router = express.Router();

router.use(requireAuth);

// List rooms inside a project belonging to the logged-in user's organisation
router.get('/project/:projectId', validateUuidParam('projectId', 'INVALID_PROJECT_ID'), async (req, res) => {
  try {
    const result = await db.query(
      `SELECT r.id, r.project_id, r.name, r.room_type, r.length, r.width, r.height, r.doors_json, r.windows_json, r.features_confirmed, r.created_at
       FROM rooms r
       JOIN projects p ON p.id = r.project_id
       WHERE r.project_id = $1 AND p.organisation_id = $2
       ORDER BY r.created_at DESC`,
      [req.params.projectId, req.user.organisationId]
    );
    return res.json({ rooms: result.rows });
  } catch (err) {
    console.error('[rooms]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Get a single room belonging to the logged-in user's organisation
router.get('/:id', validateUuidParam('id', 'INVALID_ROOM_ID'), async (req, res) => {
  try {
    const result = await db.query(
      `SELECT r.id, r.project_id, r.name, r.room_type, r.length, r.width, r.height,
              r.doors_json, r.windows_json, r.floor_plan_key, r.photo_key, r.features_confirmed, r.created_at
       FROM rooms r
       JOIN projects p ON p.id = r.project_id
       WHERE r.id = $1 AND p.organisation_id = $2`,
      [req.params.id, req.user.organisationId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
    }
    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'room_features_confirmed', $3)`,
      [req.user.organisationId, req.user.userId, JSON.stringify({ roomId: req.params.id })]
    );
    return res.json({ room: result.rows[0] });
  } catch (err) {
    console.error('[rooms]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Create a room with measurements inside an authorised project
router.post('/', validateBody(createRoomSchema), async (req, res) => {
  const {
    projectId,
    name,
    roomType,
    length,
    width,
    height,
    doors = [],
    windows = [],
  } = req.body;

  const numLength = Number(length);
  const numWidth = Number(width);
  const numHeight = Number(height);
  if (
    !Number.isFinite(numLength) || numLength <= 0 ||
    !Number.isFinite(numWidth) || numWidth <= 0 ||
    !Number.isFinite(numHeight) || numHeight <= 0
  ) {
    return res.status(400).json({
      error: 'INVALID_MEASUREMENTS',
      message: 'length, width, and height must be positive numbers greater than zero',
    });
  }

  try {
    const projRes = await db.query(
      'SELECT id FROM projects WHERE id = $1 AND organisation_id = $2',
      [projectId, req.user.organisationId]
    );
    if (projRes.rows.length === 0) {
      return res.status(404).json({ error: 'PROJECT_NOT_FOUND' });
    }

    const result = await db.query(
      `INSERT INTO rooms (project_id, name, room_type, length, width, height, doors_json, windows_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, project_id, name, room_type, length, width, height, doors_json, windows_json, features_confirmed, created_at`,
      [projectId, name, roomType, length, width, height, JSON.stringify(doors), JSON.stringify(windows)]
    );
    return res.status(201).json({ room: result.rows[0] });
  } catch (err) {
    console.error('[rooms]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Confirm or update detected room dimensions, doors, and windows
router.post(
  '/:id/confirm-features',
  validateUuidParam('id', 'INVALID_ROOM_ID'),
  validateBody(confirmRoomFeaturesSchema),
  async (req, res) => {
  const { length, width, height, doors, windows } = req.body;
  for (const [field, val] of [['length', length], ['width', width], ['height', height]]) {
    if (val !== undefined && val !== null) {
      const num = Number(val);
      if (!Number.isFinite(num) || num <= 0) {
        return res.status(400).json({
          error: 'INVALID_MEASUREMENTS',
          message: `${field} must be a positive number greater than zero`,
        });
      }
    }
  }
  try {
    const result = await db.query(
      `UPDATE rooms r
       SET length = COALESCE($1, r.length),
           width = COALESCE($2, r.width),
           height = COALESCE($3, r.height),
           doors_json = COALESCE($4, r.doors_json),
           windows_json = COALESCE($5, r.windows_json),
           features_confirmed = TRUE
       FROM projects p
       WHERE r.project_id = p.id AND r.id = $6 AND p.organisation_id = $7
       RETURNING r.id, r.project_id, r.name, r.room_type, r.length, r.width, r.height, r.doors_json, r.windows_json, r.features_confirmed`,
      [
        length ?? null,
        width ?? null,
        height ?? null,
        doors ? JSON.stringify(doors) : null,
        windows ? JSON.stringify(windows) : null,
        req.params.id,
        req.user.organisationId,
      ]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
    }
    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'room_features_confirmed', $3)`,
      [req.user.organisationId, req.user.userId, JSON.stringify({ roomId: req.params.id })]
    );
    return res.json({ room: result.rows[0] });
  } catch (err) {
    console.error('[rooms]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
