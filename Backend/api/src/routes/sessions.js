const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const AGENT_URL = process.env.AGENT_SERVICE_URL || 'http://localhost:8000';

router.use(requireAuth);

// List design sessions for an authorised room
router.get('/room/:roomId', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT ds.id, ds.room_id, ds.status, ds.preferences_json, ds.created_at, ds.updated_at
       FROM design_sessions ds
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE ds.room_id = $1 AND p.organisation_id = $2
       ORDER BY ds.created_at DESC`,
      [req.params.roomId, req.user.organisationId]
    );
    return res.json({ sessions: result.rows });
  } catch (err) {
    console.error('[sessions]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Create a new design session for an authorised room
router.post('/', async (req, res) => {
  const { roomId, preferences = {} } = req.body;
  if (!roomId) {
    return res.status(400).json({ error: 'roomId is required' });
  }
  try {
    const roomRes = await db.query(
      `SELECT r.id
       FROM rooms r
       JOIN projects p ON p.id = r.project_id
       WHERE r.id = $1 AND p.organisation_id = $2`,
      [roomId, req.user.organisationId]
    );
    if (roomRes.rows.length === 0) {
      return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
    }

    const result = await db.query(
      `INSERT INTO design_sessions (room_id, created_by, status, preferences_json)
       VALUES ($1, $2, 'needs_input', $3)
       RETURNING id, room_id, status, preferences_json, created_at`,
      [roomId, req.user.userId, JSON.stringify(preferences)]
    );
    return res.status(201).json({ session: result.rows[0] });
  } catch (err) {
    console.error('[sessions]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Update client preferences (theme, colours, storage, pooja corner, budget, avoid list)
router.patch('/:id/preferences', async (req, res) => {
  const { preferences } = req.body;
  if (!preferences || typeof preferences !== 'object') {
    return res.status(400).json({ error: 'preferences object is required' });
  }
  try {
    const result = await db.query(
      `UPDATE design_sessions ds
       SET preferences_json = ds.preferences_json || $1::jsonb,
           updated_at = NOW()
       FROM rooms r
       JOIN projects p ON p.id = r.project_id
       WHERE ds.room_id = r.id AND ds.id = $2 AND p.organisation_id = $3
       RETURNING ds.id, ds.room_id, ds.status, ds.preferences_json, ds.updated_at`,
      [JSON.stringify(preferences), req.params.id, req.user.organisationId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
    }
    return res.json({ session: result.rows[0] });
  } catch (err) {
    console.error('[sessions]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Get session details and its 2D layout versions (scoped to user's organisation)
router.get('/:id', async (req, res) => {
  try {
    const sessionRes = await db.query(
      `SELECT ds.id, ds.room_id, ds.status, ds.preferences_json, ds.created_at, ds.updated_at
       FROM design_sessions ds
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE ds.id = $1 AND p.organisation_id = $2`,
      [req.params.id, req.user.organisationId]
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
    console.error('[sessions]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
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
    const sessionCheck = await db.query(
      `SELECT ds.id, r.length, r.width, r.height, r.doors_json, r.windows_json, p.unit_system
       FROM design_sessions ds
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE ds.id = $1 AND p.organisation_id = $2`,
      [req.params.id, req.user.organisationId]
    );
    if (sessionCheck.rows.length === 0) {
      return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
    }

    const dbRow = sessionCheck.rows[0];
    const authoritativeLayout = {
      ...layout2d,
      room: {
        unit: dbRow.unit_system,
        length: Number(dbRow.length),
        width: Number(dbRow.width),
        height: Number(dbRow.height),
      },
      openings: [...(dbRow.doors_json || []), ...(dbRow.windows_json || [])],
    };

    // Validate 2D layout geometry, overlaps, walkway space, and door/window clearance via FastAPI agent
    const agentRes = await fetch(`${AGENT_URL}/validate-layout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(authoritativeLayout),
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
        JSON.stringify(authoritativeLayout),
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
    console.error('[sessions/validate]', err);
    return res.status(500).json({ error: 'VALIDATION_OR_DB_ERROR' });
  }
});

// Approve a validated 2D version before queuing a Blender render
router.post('/:id/versions/:versionId/approve', async (req, res) => {
  try {
    const versionRes = await db.query(
      `SELECT dv.id, dv.validation_passed
       FROM design_versions dv
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE dv.id = $1 AND dv.session_id = $2 AND p.organisation_id = $3`,
      [req.params.versionId, req.params.id, req.user.organisationId]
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
    console.error('[sessions]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Trigger Claude + LangGraph 2D layout generation for an authorised session
router.post('/:id/generate', async (req, res) => {
  try {
    const sessionRes = await db.query(
      `SELECT s.id, s.preferences_json, r.length, r.width, r.height, r.doors_json, r.windows_json,
              p.unit_system, o.id AS organisation_id, o.token_limit, o.tokens_used, o.is_active
       FROM design_sessions s
       JOIN rooms r ON r.id = s.room_id
       JOIN projects p ON p.id = r.project_id
       JOIN organisations o ON o.id = p.organisation_id
       WHERE s.id = $1 AND p.organisation_id = $2`,
      [req.params.id, req.user.organisationId]
    );

    if (sessionRes.rows.length === 0) {
      return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
    }

    const row = sessionRes.rows[0];
    if (!row.is_active) {
      return res.status(403).json({ error: 'ORGANISATION_INACTIVE' });
    }
    if (Number(row.tokens_used) >= Number(row.token_limit)) {
      return res.status(429).json({
        error: 'TOKEN_LIMIT_EXCEEDED',
        message: 'Organisation token limit reached. Please contact support to increase quota.',
        tokenLimit: Number(row.token_limit),
        tokensUsed: Number(row.tokens_used),
      });
    }

    const openings = [...(row.doors_json || []), ...(row.windows_json || [])];
    const useMock = Boolean(req.body && req.body.useMock);

    let agentRes;
    try {
      agentRes = await fetch(`${AGENT_URL}/generate-layout`, {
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
          use_mock: useMock,
        }),
      });
    } catch (networkErr) {
      return res.status(503).json({
        error: 'AI_SERVICE_UNAVAILABLE',
        message: `Could not reach AI agent service: ${networkErr.message}`,
      });
    }

    if (!agentRes.ok) {
      const text = await agentRes.text();
      let parsedDetail = text;
      try {
        const parsed = JSON.parse(text);
        parsedDetail = (parsed.detail && parsed.detail.message) || parsed.detail || text;
      } catch {
        // keep raw text
      }
      return res.status(agentRes.status).json({
        error: 'AI_PROVIDER_ERROR',
        message: parsedDetail,
      });
    }

    const generated = await agentRes.json();
    const tokensIn = Number(generated.tokens_input || 0);
    const tokensOut = Number(generated.tokens_output || 0);
    const totalTokens = tokensIn + tokensOut;
    const costUsd = Number(generated.estimated_cost_usd || 0);

    const authoritativeGeneratedLayout = generated.layout_2d
      ? {
          ...generated.layout_2d,
          room: {
            unit: row.unit_system,
            length: Number(row.length),
            width: Number(row.width),
            height: Number(row.height),
          },
          openings,
        }
      : {};

    const countRes = await db.query(
      'SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version FROM design_versions WHERE session_id = $1',
      [req.params.id]
    );
    const nextVersion = countRes.rows[0].next_version;

    const insertRes = await db.query(
      `INSERT INTO design_versions
        (session_id, version_number, layout_2d_json, validation_passed, validation_notes, model_version, prompt_version, tokens_input, tokens_output, estimated_cost_usd)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, session_id, version_number, layout_2d_json, validation_passed, validation_notes, is_approved, model_version, prompt_version, tokens_input, tokens_output, estimated_cost_usd, created_at`,
      [
        req.params.id,
        nextVersion,
        JSON.stringify(authoritativeGeneratedLayout),
        Boolean(generated.success),
        JSON.stringify(generated.validation_errors || []),
        generated.model_version,
        generated.prompt_version,
        tokensIn,
        tokensOut,
        costUsd,
      ]
    );

    if (totalTokens > 0) {
      await db.query(
        'UPDATE organisations SET tokens_used = tokens_used + $1 WHERE id = $2',
        [totalTokens, row.organisation_id]
      );
    }

    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'layout_generated', $3)`,
      [
        row.organisation_id,
        req.user.userId,
        JSON.stringify({
          sessionId: req.params.id,
          versionId: insertRes.rows[0].id,
          model: generated.model_version,
          tokensInput: tokensIn,
          tokensOutput: tokensOut,
          estimatedCostUsd: costUsd,
        }),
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
        input: tokensIn,
        output: tokensOut,
        total: totalTokens,
      },
      estimatedCostUsd: costUsd,
      attempts: generated.attempts,
    });
  } catch (err) {
    console.error('[sessions/generate]', err);
    return res.status(500).json({ error: 'GENERATION_ERROR' });
  }
});

// Apply a natural-language change request (e.g. "Change sofa to walnut") to an existing version
router.post('/:id/versions/:versionId/revise-text', async (req, res) => {
  const { instruction, useMock = false } = req.body;
  if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
    return res.status(400).json({ error: 'instruction is required' });
  }

  try {
    const parentRes = await db.query(
      `SELECT dv.id, dv.layout_2d_json, r.length, r.width, r.height, r.doors_json, r.windows_json, p.unit_system,
              o.id AS organisation_id, o.token_limit, o.tokens_used, o.is_active
       FROM design_versions dv
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       JOIN organisations o ON o.id = p.organisation_id
       WHERE dv.id = $1 AND dv.session_id = $2 AND p.organisation_id = $3`,
      [req.params.versionId, req.params.id, req.user.organisationId]
    );
    if (parentRes.rows.length === 0) {
      return res.status(404).json({ error: 'PARENT_VERSION_NOT_FOUND' });
    }

    const dbRow = parentRes.rows[0];
    if (!dbRow.is_active) {
      return res.status(403).json({ error: 'ORGANISATION_INACTIVE' });
    }
    if (Number(dbRow.tokens_used) >= Number(dbRow.token_limit)) {
      return res.status(429).json({
        error: 'TOKEN_LIMIT_EXCEEDED',
        message: 'Organisation token limit reached. Please contact support to increase quota.',
        tokenLimit: Number(dbRow.token_limit),
        tokensUsed: Number(dbRow.tokens_used),
      });
    }

    const authoritativeRoom = {
      unit: dbRow.unit_system,
      length: Number(dbRow.length),
      width: Number(dbRow.width),
      height: Number(dbRow.height),
    };
    const authoritativeOpenings = [...(dbRow.doors_json || []), ...(dbRow.windows_json || [])];
    const authoritativeParent = {
      ...(dbRow.layout_2d_json || {}),
      room: authoritativeRoom,
      openings: authoritativeOpenings,
    };

    let agentRes;
    try {
      agentRes = await fetch(`${AGENT_URL}/revise-layout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parent_layout: authoritativeParent,
          instruction: instruction.trim(),
          use_mock: Boolean(useMock),
        }),
      });
    } catch (networkErr) {
      return res.status(503).json({
        error: 'AI_SERVICE_UNAVAILABLE',
        message: `Could not reach AI agent service: ${networkErr.message}`,
      });
    }

    if (!agentRes.ok) {
      const text = await agentRes.text();
      let parsedDetail = text;
      try {
        const parsed = JSON.parse(text);
        parsedDetail = (parsed.detail && parsed.detail.message) || parsed.detail || text;
      } catch {
        // keep raw text
      }
      return res.status(agentRes.status).json({ error: 'AI_PROVIDER_ERROR', message: parsedDetail });
    }

    const revised = await agentRes.json();
    const tokensIn = Number(revised.tokens_input || 0);
    const tokensOut = Number(revised.tokens_output || 0);
    const totalTokens = tokensIn + tokensOut;
    const costUsd = Number(revised.estimated_cost_usd || 0);

    const authoritativeRevisedLayout = revised.layout_2d
      ? {
          ...revised.layout_2d,
          room: authoritativeRoom,
          openings: authoritativeOpenings,
        }
      : {};

    const countRes = await db.query(
      'SELECT COALESCE(MAX(version_number), 0) + 1 AS next_version FROM design_versions WHERE session_id = $1',
      [req.params.id]
    );
    const nextVersion = countRes.rows[0].next_version;

    const notes = [`Instruction: ${instruction.trim()}`, ...(revised.validation_errors || [])];
    const insertRes = await db.query(
      `INSERT INTO design_versions
        (session_id, parent_version_id, version_number, layout_2d_json, validation_passed, validation_notes, model_version, prompt_version, tokens_input, tokens_output, estimated_cost_usd)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, session_id, parent_version_id, version_number, layout_2d_json, validation_passed, validation_notes, is_approved, model_version, prompt_version, tokens_input, tokens_output, estimated_cost_usd, created_at`,
      [
        req.params.id,
        req.params.versionId,
        nextVersion,
        JSON.stringify(authoritativeRevisedLayout),
        Boolean(revised.success),
        JSON.stringify(notes),
        revised.model_version,
        revised.prompt_version,
        tokensIn,
        tokensOut,
        costUsd,
      ]
    );

    if (totalTokens > 0) {
      await db.query(
        'UPDATE organisations SET tokens_used = tokens_used + $1 WHERE id = $2',
        [totalTokens, dbRow.organisation_id]
      );
    }

    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'layout_revised_text', $3)`,
      [
        dbRow.organisation_id,
        req.user.userId,
        JSON.stringify({
          sessionId: req.params.id,
          parentVersionId: req.params.versionId,
          versionId: insertRes.rows[0].id,
          instruction: instruction.trim(),
          model: revised.model_version,
          tokensInput: tokensIn,
          tokensOutput: tokensOut,
          estimatedCostUsd: costUsd,
        }),
      ]
    );

    if (revised.success) {
      await db.query(
        `UPDATE design_sessions SET status = 'awaiting_approval', updated_at = NOW() WHERE id = $1`,
        [req.params.id]
      );
    }

    return res.status(201).json({
      version: insertRes.rows[0],
      tokens: {
        input: tokensIn,
        output: tokensOut,
        total: totalTokens,
      },
      estimatedCostUsd: costUsd,
    });
  } catch (err) {
    console.error('[sessions/revise-text]', err);
    return res.status(500).json({ error: 'REVISION_ERROR' });
  }
});

// Create a targeted revision from an existing version while keeping the old version intact
router.post('/:id/versions/:versionId/revise', async (req, res) => {
  const { layout2d, changeNote = null } = req.body;
  if (!layout2d) {
    return res.status(400).json({ error: 'layout2d is required' });
  }

  try {
    const parentRes = await db.query(
      `SELECT dv.id, r.length, r.width, r.height, r.doors_json, r.windows_json, p.unit_system
       FROM design_versions dv
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE dv.id = $1 AND dv.session_id = $2 AND p.organisation_id = $3`,
      [req.params.versionId, req.params.id, req.user.organisationId]
    );
    if (parentRes.rows.length === 0) {
      return res.status(404).json({ error: 'PARENT_VERSION_NOT_FOUND' });
    }

    const dbRow = parentRes.rows[0];
    const authoritativeLayout = {
      ...layout2d,
      room: {
        unit: dbRow.unit_system,
        length: Number(dbRow.length),
        width: Number(dbRow.width),
        height: Number(dbRow.height),
      },
      openings: [...(dbRow.doors_json || []), ...(dbRow.windows_json || [])],
    };

    const agentRes = await fetch(`${AGENT_URL}/validate-layout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(authoritativeLayout),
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

    const notes = [...(validation.errors || [])];
    if (changeNote) {
      notes.unshift(`Revision note: ${changeNote}`);
    }

    const insertRes = await db.query(
      `INSERT INTO design_versions
        (session_id, parent_version_id, version_number, layout_2d_json, validation_passed, validation_notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, session_id, parent_version_id, version_number, validation_passed, validation_notes, is_approved, created_at`,
      [
        req.params.id,
        req.params.versionId,
        nextVersion,
        JSON.stringify(authoritativeLayout),
        validation.valid,
        JSON.stringify(notes),
      ]
    );

    return res.status(201).json({
      version: insertRes.rows[0],
      validation,
    });
  } catch (err) {
    console.error('[sessions/revise-text]', err);
    return res.status(500).json({ error: 'REVISION_ERROR' });
  }
});

// Compare two saved versions in an authorised session
router.get('/:id/compare', async (req, res) => {
  const { v1, v2 } = req.query;
  if (!v1 || !v2) {
    return res.status(400).json({ error: 'v1 and v2 query parameters are required' });
  }
  try {
    const result = await db.query(
      `SELECT dv.id, dv.version_number, dv.parent_version_id, dv.layout_2d_json, dv.validation_passed, dv.is_approved, dv.created_at
       FROM design_versions dv
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE dv.session_id = $1 AND p.organisation_id = $2 AND dv.id IN ($3, $4)
       ORDER BY dv.version_number ASC`,
      [req.params.id, req.user.organisationId, v1, v2]
    );
    if (result.rows.length < 2) {
      return res.status(404).json({ error: 'VERSIONS_NOT_FOUND' });
    }
    return res.json({
      baseVersion: result.rows[0],
      revisedVersion: result.rows[1],
    });
  } catch (err) {
    console.error('[sessions]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
