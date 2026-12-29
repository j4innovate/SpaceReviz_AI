const express = require('express');
const db = require('../db');

const router = express.Router();
const AGENT_URL = process.env.AGENT_SERVICE_URL || 'http://localhost:8000';

// Create a new design session for a room
router.post('/', async (req, res) => {
  const { roomId, createdBy = null, preferences = {} } = req.body;
  if (!roomId) {
    return res.status(400).json({ error: 'roomId is required' });
  }
  try {
    const result = await db.query(
      `INSERT INTO design_sessions (room_id, created_by, status, preferences_json)
       VALUES ($1, $2, 'needs_input', $3)
       RETURNING id, room_id, status, preferences_json, created_at`,
      [roomId, createdBy, JSON.stringify(preferences)]
    );
    return res.status(201).json({ session: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Get session details and its 2D layout versions
router.get('/:id', async (req, res) => {
  try {
    const sessionRes = await db.query(
      'SELECT id, room_id, status, preferences_json, created_at, updated_at FROM design_sessions WHERE id = $1',
      [req.params.id]
    );
    if (sessionRes.rows.length === 0) {
      return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
    }
    const versionsRes = await db.query(
      `SELECT id, parent_version_id, version_number, layout_2d_json, validation_passed, validation_notes, is_approved, model_version, prompt_version, created_at
       FROM design_versions WHERE session_id = $1 ORDER BY version_number DESC`,
      [req.params.id]
    );
    return res.json({
      session: sessionRes.rows[0],
      versions: versionsRes.rows,
    });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Save a new 2D layout version after validating with the Python agent service
router.post('/:id/versions', async (req, res) => {
  const {
    layout2d,
    parentVersionId = null,
    modelVersion = null,
    promptVersion = null,
  } = req.body;

  if (!layout2d) {
    return res.status(400).json({ error: 'layout2d is required' });
  }

  try {
    // Validate 2D layout geometry, overlaps, and door clearance via FastAPI agent
    const agentRes = await fetch(`${AGENT_URL}/validate-layout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(layout2d),
    });

    if (!agentRes.ok) {
      const text = await agentRes.text();
      return res.status(422).json({ error: 'LAYOUT_SCHEMA_INVALID', details: text });
    }

    const validation = await agentRes.json();

    const countRes = await db.query(
      'SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version FROM design_versions WHERE session_id = $1',
      [req.params.id]
    );
    const nextVersion = countRes.rows[0].next_version;

    const insertRes = await db.query(
      `INSERT INTO design_versions
        (session_id, parent_version_id, version_number, layout_2d_json, validation_passed, validation_notes, model_version, prompt_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, session_id, parent_version_id, version_number, validation_passed, validation_notes, is_approved, created_at`,
      [
        req.params.id,
        parentVersionId,
        nextVersion,
        JSON.stringify(layout2d),
        validation.valid,
        JSON.stringify(validation.errors || []),
        modelVersion,
        promptVersion,
      ]
    );

    if (validation.valid) {
      await db.query(
        `UPDATE design_sessions SET status = 'awaiting_approval', updated_at = NOW() WHERE id = $1`,
        [req.params.id]
      );
    }

    return res.status(201).json({
      version: insertRes.rows[0],
      validation,
    });
  } catch (err) {
    return res.status(500).json({ error: 'VALIDATION_OR_DB_ERROR', message: err.message });
  }
});

// Approve a validated 2D version before queuing a Blender render
router.post('/:id/versions/:versionId/approve', async (req, res) => {
  try {
    const versionRes = await db.query(
      `SELECT id, validation_passed FROM design_versions WHERE id = $1 AND session_id = $2`,
      [req.params.versionId, req.params.id]
    );
    if (versionRes.rows.length === 0) {
      return res.status(404).json({ error: 'VERSION_NOT_FOUND' });
    }
    if (!versionRes.rows[0].validation_passed) {
      return res.status(400).json({ error: 'CANNOT_APPROVE_INVALID_LAYOUT' });
    }

    await db.query(
      `UPDATE design_versions SET is_approved = TRUE WHERE id = $1`,
      [req.params.versionId]
    );
    await db.query(
      `UPDATE design_sessions SET status = 'approved', updated_at = NOW() WHERE id = $1`,
      [req.params.id]
    );

    return res.json({ approved: true, versionId: req.params.versionId });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Trigger Claude + LangGraph 2D layout generation for an existing session
router.post('/:id/generate', async (req, res) => {
  try {
    const sessionRes = await db.query(
      `SELECT s.id, s.preferences_json, r.length, r.width, r.height, r.doors_json, r.windows_json, p.unit_system
       FROM design_sessions s
       JOIN rooms r ON r.id = s.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE s.id = $1`,
      [req.params.id]
    );

    if (sessionRes.rows.length === 0) {
      return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
    }

    const row = sessionRes.rows[0];
    const openings = [...(row.doors_json || []), ...(row.windows_json || [])];

    const agentRes = await fetch(`${AGENT_URL}/generate-layout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room: {
          unit: row.unit_system,
          length: Number(row.length),
          width: Number(row.width),
          height: Number(row.height),
        },
        openings,
        preferences: row.preferences_json || {},
      }),
    });

    if (!agentRes.ok) {
      const details = await agentRes.text();
      return res.status(agentRes.status).json({ error: 'AGENT_ERROR', details });
    }

    const generated = await agentRes.json();

    const countRes = await db.query(
      'SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version FROM design_versions WHERE session_id = $1',
      [req.params.id]
    );
    const nextVersion = countRes.rows[0].next_version;

    const insertRes = await db.query(
      `INSERT INTO design_versions
        (session_id, version_number, layout_2d_json, validation_passed, validation_notes, model_version, prompt_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, session_id, version_number, validation_passed, validation_notes, is_approved, model_version, prompt_version, created_at`,
      [
        req.params.id,
        nextVersion,
        JSON.stringify(generated.layout_2d || {}),
        Boolean(generated.success),
        JSON.stringify(generated.validation_errors || []),
        generated.model_version,
        generated.prompt_version,
      ]
    );

    if (generated.success) {
      await db.query(
        `UPDATE design_sessions SET status = 'awaiting_approval', updated_at = NOW() WHERE id = $1`,
        [req.params.id]
      );
    }

    return res.status(201).json({
      version: insertRes.rows[0],
      tokens: {
        input: generated.tokens_input,
        output: generated.tokens_output,
      },
      attempts: generated.attempts,
    });
  } catch (err) {
    return res.status(500).json({ error: 'GENERATION_ERROR', message: err.message });
  }
});

module.exports = router;
