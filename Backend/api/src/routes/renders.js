const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.use(requireAuth);

// Queue a new Blender 360 render job for an approved 2D design version owned by the user's organisation
router.post('/queue', async (req, res) => {
  const { versionId, idempotencyKey } = req.body;
  if (!versionId || !UUID_RE.test(versionId)) {
    return res.status(400).json({ error: 'INVALID_VERSION_ID' });
  }

  const key = idempotencyKey || crypto.randomUUID();

  try {
    // Return existing job if idempotency key was already used within this organisation
    const existing = await db.query(
      `SELECT rj.id, rj.version_id, rj.idempotency_key, rj.status, rj.retry_count, rj.created_at
       FROM render_jobs rj
       JOIN design_versions dv ON dv.id = rj.version_id
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE rj.idempotency_key = $1 AND p.organisation_id = $2`,
      [key, req.user.organisationId]
    );
    if (existing.rows.length > 0) {
      return res.status(200).json({ job: existing.rows[0], deduplicated: true });
    }

    const versionRes = await db.query(
      `SELECT dv.id, dv.session_id, dv.is_approved
       FROM design_versions dv
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE dv.id = $1 AND p.organisation_id = $2`,
      [versionId, req.user.organisationId]
    );
    if (versionRes.rows.length === 0) {
      return res.status(404).json({ error: 'VERSION_NOT_FOUND' });
    }
    if (!versionRes.rows[0].is_approved) {
      return res.status(400).json({ error: 'VERSION_NOT_APPROVED_FOR_RENDER' });
    }

    const insertRes = await db.query(
      `INSERT INTO render_jobs (version_id, idempotency_key, status)
       VALUES ($1, $2, 'queued')
       RETURNING id, version_id, idempotency_key, status, retry_count, created_at`,
      [versionId, key]
    );

    await db.query(
      `UPDATE design_sessions SET status = 'rendering', updated_at = NOW() WHERE id = $1`,
      [versionRes.rows[0].session_id]
    );

    return res.status(201).json({ job: insertRes.rows[0], deduplicated: false });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'IDEMPOTENCY_KEY_CONFLICT' });
    }
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// List render jobs for an authorised design session
router.get('/session/:sessionId', async (req, res) => {
  if (!UUID_RE.test(req.params.sessionId)) {
    return res.status(400).json({ error: 'INVALID_SESSION_ID' });
  }
  try {
    const result = await db.query(
      `SELECT rj.id, rj.version_id, rj.status, rj.retry_count, rj.output_360_keys, rj.thumbnail_key, rj.estimated_cost_usd, rj.error_message, rj.created_at, rj.updated_at
       FROM render_jobs rj
       JOIN design_versions dv ON dv.id = rj.version_id
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE ds.id = $1 AND p.organisation_id = $2
       ORDER BY rj.created_at DESC`,
      [req.params.sessionId, req.user.organisationId]
    );
    return res.json({ jobs: result.rows });
  } catch (err) {
    console.error('[renders]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Get render job status and output keys (scoped to user's organisation)
router.get('/:id', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'INVALID_JOB_ID' });
  }
  try {
    const result = await db.query(
      `SELECT rj.id, rj.version_id, rj.status, rj.retry_count, rj.output_360_keys, rj.thumbnail_key, rj.estimated_cost_usd, rj.error_message, rj.created_at, rj.updated_at
       FROM render_jobs rj
       JOIN design_versions dv ON dv.id = rj.version_id
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE rj.id = $1 AND p.organisation_id = $2`,
      [req.params.id, req.user.organisationId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'JOB_NOT_FOUND' });
    }
    return res.json({ job: result.rows[0] });
  } catch (err) {
    console.error('[renders]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
