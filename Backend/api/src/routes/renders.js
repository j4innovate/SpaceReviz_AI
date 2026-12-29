const express = require('express');
const crypto = require('crypto');
const db = require('../db');

const router = express.Router();

// Queue a new Blender 360 render job for an approved 2D design version
router.post('/queue', async (req, res) => {
  const { versionId, idempotencyKey } = req.body;
  if (!versionId) {
    return res.status(400).json({ error: 'versionId is required' });
  }

  const key = idempotencyKey || crypto.randomUUID();

  try {
    // Return existing job if idempotency key was already used
    const existing = await db.query(
      'SELECT id, version_id, idempotency_key, status, retry_count, created_at FROM render_jobs WHERE idempotency_key = $1',
      [key]
    );
    if (existing.rows.length > 0) {
      return res.status(200).json({ job: existing.rows[0], deduplicated: true });
    }

    const versionRes = await db.query(
      'SELECT id, session_id, is_approved FROM design_versions WHERE id = $1',
      [versionId]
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
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Get render job status and output keys
router.get('/:id', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, version_id, status, retry_count, output_360_keys, thumbnail_key, estimated_cost_usd, error_message, created_at, updated_at
       FROM render_jobs WHERE id = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'JOB_NOT_FOUND' });
    }
    return res.json({ job: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

module.exports = router;
