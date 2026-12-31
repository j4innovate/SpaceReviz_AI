const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { getAgentInternalApiKey } = require('../utils/auth');
const {
  isUuid,
  validateBody,
  validateUuidParam,
  createSessionSchema,
  updatePreferencesSchema,
  createVersionSchema,
  generateLayoutSchema,
  reviseTextSchema,
  reviseLayoutSchema,
} = require('../utils/validation');
const {
  DEFAULT_MAX_ATTEMPTS,
  estimateGenerateReservation,
  estimateReviseReservation,
  reserveTokenBudget,
  reconcileTokenBudget,
  releaseTokenBudget,
} = require('../utils/budget');

const router = express.Router();
const AGENT_URL = process.env.AGENT_SERVICE_URL || 'http://localhost:8000';
// Must exceed Python agent worst-case wall time:
// generate: max_attempts(3) * (1 + max_retries(1)) * 25s = 150s -> 165s API timeout
// revise:   1 * (1 + max_retries(1)) * 25s = 50s -> 65s API timeout
const AGENT_VALIDATE_TIMEOUT_MS = 15000;
const AGENT_GENERATE_TIMEOUT_MS = 165000;
const AGENT_REVISE_TIMEOUT_MS = 65000;

function isConnectionRefusedError(err) {
  return Boolean(err && (err.code === 'ECONNREFUSED' || (err.cause && err.cause.code === 'ECONNREFUSED')));
}

async function handleNonOkAgentResponse(agentRes, { reservedOrgId, reservedAmount, actorId, sessionId, action }) {
  const status = agentRes.status;
  // Rejected before route handler runs -> Claude was definitely not called
  if (status === 401 || status === 422) {
    await releaseTokenBudget(reservedOrgId, reservedAmount);
    return { status, error: 'AI_PROVIDER_ERROR' };
  }

  let parsedDetail = null;
  try {
    const body = await agentRes.json();
    parsedDetail = body && typeof body.detail === 'object' ? body.detail : null;
  } catch {
    parsedDetail = null;
  }

  if (parsedDetail && parsedDetail.usage_unknown === true) {
    console.warn(
      `[sessions/${action}] agent reported usage_unknown=true; keeping ${reservedAmount} token reservation for org ${reservedOrgId}`
    );
    return { status, error: 'AI_PROVIDER_ERROR' };
  }

  if (parsedDetail && parsedDetail.claude_called === false) {
    await releaseTokenBudget(reservedOrgId, reservedAmount);
    return { status, error: 'AI_PROVIDER_ERROR' };
  }

  if (
    parsedDetail &&
    parsedDetail.claude_called === true &&
    Number.isFinite(Number(parsedDetail.tokens_input)) &&
    Number.isFinite(Number(parsedDetail.tokens_output))
  ) {
    const tokensIn = Math.max(0, Number(parsedDetail.tokens_input));
    const tokensOut = Math.max(0, Number(parsedDetail.tokens_output));
    const totalTokens = tokensIn + tokensOut;
    const costUsd = Math.max(0, Number(parsedDetail.estimated_cost_usd || 0));
    await reconcileTokenBudget(reservedOrgId, reservedAmount, totalTokens);
    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, $3, $4)`,
      [
        reservedOrgId,
        actorId,
        `${action}_failed_charged`,
        JSON.stringify({ sessionId, tokensInput: tokensIn, tokensOutput: tokensOut, estimatedCostUsd: costUsd }),
      ]
    );
    return { status, error: 'AI_PROVIDER_ERROR' };
  }

  // Unknown outcome: keep reservation charged and log server-side warning
  console.warn(
    `[sessions/${action}] unknown agent outcome (status ${status}); keeping ${reservedAmount} token reservation for org ${reservedOrgId}`
  );
  return { status, error: 'AI_PROVIDER_ERROR' };
}

function agentHeaders() {
  return {
    'Content-Type': 'application/json',
    'X-Agent-Api-Key': getAgentInternalApiKey(),
  };
}

router.use(requireAuth);

// List design sessions for an authorised room
router.get('/room/:roomId', validateUuidParam('roomId', 'INVALID_ROOM_ID'), async (req, res) => {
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
router.post('/', validateBody(createSessionSchema), async (req, res) => {
  const { roomId, preferences = {} } = req.body;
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
router.patch(
  '/:id/preferences',
  validateUuidParam('id', 'INVALID_SESSION_ID'),
  validateBody(updatePreferencesSchema),
  async (req, res) => {
    const { preferences } = req.body;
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
router.get('/:id', validateUuidParam('id', 'INVALID_SESSION_ID'), async (req, res) => {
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
router.post(
  '/:id/versions',
  validateUuidParam('id', 'INVALID_SESSION_ID'),
  validateBody(createVersionSchema),
  async (req, res) => {
    const {
      layout2d,
      parentVersionId = null,
      modelVersion = null,
      promptVersion = null,
    } = req.body;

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

      if (parentVersionId) {
        const parentCheck = await db.query(
          `SELECT dv.id
           FROM design_versions dv
           JOIN design_sessions ds ON ds.id = dv.session_id
           JOIN rooms r ON r.id = ds.room_id
           JOIN projects p ON p.id = r.project_id
           WHERE dv.id = $1 AND dv.session_id = $2 AND p.organisation_id = $3`,
          [parentVersionId, req.params.id, req.user.organisationId]
        );
        if (parentCheck.rows.length === 0) {
          return res.status(404).json({ error: 'PARENT_VERSION_NOT_FOUND' });
        }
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
      headers: agentHeaders(),
      body: JSON.stringify(authoritativeLayout),
      signal: AbortSignal.timeout(AGENT_VALIDATE_TIMEOUT_MS),
    });

    if (!agentRes.ok) {
      const text = await agentRes.text();
      console.error('[sessions/versions] agent validate rejected', agentRes.status, text);
      return res.status(422).json({ error: 'LAYOUT_SCHEMA_INVALID' });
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
router.post(
  '/:id/versions/:versionId/approve',
  validateUuidParam('id', 'INVALID_SESSION_ID'),
  validateUuidParam('versionId', 'INVALID_VERSION_ID'),
  async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const versionRes = await client.query(
      `SELECT dv.id, dv.validation_passed
       FROM design_versions dv
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE dv.id = $1 AND dv.session_id = $2 AND p.organisation_id = $3`,
      [req.params.versionId, req.params.id, req.user.organisationId]
    );
    if (versionRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'VERSION_NOT_FOUND' });
    }
    if (!versionRes.rows[0].validation_passed) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'CANNOT_APPROVE_INVALID_LAYOUT' });
    }

    await client.query(
      `UPDATE design_versions SET is_approved = TRUE WHERE id = $1`,
      [req.params.versionId]
    );
    await client.query(
      `UPDATE design_sessions SET status = 'approved', updated_at = NOW() WHERE id = $1`,
      [req.params.id]
    );
    await client.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'design_version_approved', $3)`,
      [
        req.user.organisationId,
        req.user.userId,
        JSON.stringify({ sessionId: req.params.id, versionId: req.params.versionId }),
      ]
    );
    await client.query('COMMIT');

    return res.json({ approved: true, versionId: req.params.versionId });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    console.error('[sessions]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  } finally {
    client.release();
  }
});

// Trigger Claude + LangGraph 2D layout generation for an authorised session
router.post(
  '/:id/generate',
  validateUuidParam('id', 'INVALID_SESSION_ID'),
  validateBody(generateLayoutSchema),
  async (req, res) => {
    let reservedOrgId = null;
    let reservedAmount = 0;
    let reconciled = false;

    try {
      const sessionRes = await db.query(
        `SELECT s.id, s.preferences_json, r.length, r.width, r.height, r.doors_json, r.windows_json,
                p.unit_system, o.id AS organisation_id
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
      const roomPayload = {
        unit: row.unit_system,
        length: Number(row.length),
        width: Number(row.width),
        height: Number(row.height),
      };
      const openings = [...(row.doors_json || []), ...(row.windows_json || [])];
      const prefsPayload = row.preferences_json || {};
      const reserveEstimate = estimateGenerateReservation({
        room: roomPayload,
        openings,
        preferences: prefsPayload,
        maxAttempts: DEFAULT_MAX_ATTEMPTS,
      });

      const reservation = await reserveTokenBudget(row.organisation_id, reserveEstimate);
      if (!reservation.ok) {
        return res.status(reservation.status).json({
          error: reservation.error,
          ...(reservation.tokenLimit !== undefined
            ? { tokenLimit: reservation.tokenLimit, tokensUsed: reservation.tokensUsed }
            : {}),
        });
      }
      reservedOrgId = row.organisation_id;
      reservedAmount = reservation.reserved;

      const useMock = Boolean(req.body.useMock);

      let agentRes;
      try {
        agentRes = await fetch(`${AGENT_URL}/generate-layout`, {
          method: 'POST',
          headers: agentHeaders(),
          body: JSON.stringify({
            room: roomPayload,
            openings,
            preferences: prefsPayload,
            max_attempts: DEFAULT_MAX_ATTEMPTS,
            use_mock: useMock,
          }),
          signal: AbortSignal.timeout(AGENT_GENERATE_TIMEOUT_MS),
        });
      } catch (networkErr) {
        if (isConnectionRefusedError(networkErr)) {
          await releaseTokenBudget(reservedOrgId, reservedAmount);
          reconciled = true;
          console.error('[sessions/generate] agent connection refused', networkErr);
          return res.status(503).json({ error: 'AI_SERVICE_UNAVAILABLE' });
        }
        // Timeout, dropped connection, or unknown network error: keep reservation charged!
        reconciled = true;
        console.warn(
          `[sessions/generate] unknown network outcome; keeping ${reservedAmount} token reservation for org ${reservedOrgId}`,
          networkErr
        );
        return res.status(503).json({ error: 'AI_SERVICE_UNAVAILABLE' });
      }

      if (!agentRes.ok) {
        const handled = await handleNonOkAgentResponse(agentRes, {
          reservedOrgId,
          reservedAmount,
          actorId: req.user.userId,
          sessionId: req.params.id,
          action: 'layout_generated',
        });
        reconciled = true;
        return res.status(handled.status).json({ error: handled.error });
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

      await reconcileTokenBudget(reservedOrgId, reservedAmount, totalTokens);
      reconciled = true;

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
      if (reservedOrgId && !reconciled) {
        try {
          await releaseTokenBudget(reservedOrgId, reservedAmount);
        } catch (releaseErr) {
          console.error('[sessions/generate] failed to release token reservation', releaseErr);
        }
      }
      console.error('[sessions/generate]', err);
      return res.status(500).json({ error: 'GENERATION_ERROR' });
    }
  }
);

// Apply a natural-language change request (e.g. "Change sofa to walnut") to an existing version
router.post(
  '/:id/versions/:versionId/revise-text',
  validateUuidParam('id', 'INVALID_SESSION_ID'),
  validateUuidParam('versionId', 'INVALID_VERSION_ID'),
  validateBody(reviseTextSchema),
  async (req, res) => {
    const { instruction, useMock = false } = req.body;
    let reservedOrgId = null;
    let reservedAmount = 0;
    let reconciled = false;

    try {
      const parentRes = await db.query(
        `SELECT dv.id, dv.layout_2d_json, r.length, r.width, r.height, r.doors_json, r.windows_json, p.unit_system,
                o.id AS organisation_id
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
      const reserveEstimate = estimateReviseReservation({
        parentLayout: authoritativeParent,
        instruction: instruction.trim(),
      });

      const reservation = await reserveTokenBudget(dbRow.organisation_id, reserveEstimate);
      if (!reservation.ok) {
        return res.status(reservation.status).json({
          error: reservation.error,
          ...(reservation.tokenLimit !== undefined
            ? { tokenLimit: reservation.tokenLimit, tokensUsed: reservation.tokensUsed }
            : {}),
        });
      }
      reservedOrgId = dbRow.organisation_id;
      reservedAmount = reservation.reserved;

      let agentRes;
      try {
        agentRes = await fetch(`${AGENT_URL}/revise-layout`, {
          method: 'POST',
          headers: agentHeaders(),
          body: JSON.stringify({
            parent_layout: authoritativeParent,
            instruction: instruction.trim(),
            use_mock: Boolean(useMock),
          }),
          signal: AbortSignal.timeout(AGENT_REVISE_TIMEOUT_MS),
        });
      } catch (networkErr) {
        if (isConnectionRefusedError(networkErr)) {
          await releaseTokenBudget(reservedOrgId, reservedAmount);
          reconciled = true;
          console.error('[sessions/revise-text] agent connection refused', networkErr);
          return res.status(503).json({ error: 'AI_SERVICE_UNAVAILABLE' });
        }
        reconciled = true;
        console.warn(
          `[sessions/revise-text] unknown network outcome; keeping ${reservedAmount} token reservation for org ${reservedOrgId}`,
          networkErr
        );
        return res.status(503).json({ error: 'AI_SERVICE_UNAVAILABLE' });
      }

      if (!agentRes.ok) {
        const handled = await handleNonOkAgentResponse(agentRes, {
          reservedOrgId,
          reservedAmount,
          actorId: req.user.userId,
          sessionId: req.params.id,
          action: 'layout_revised_text',
        });
        reconciled = true;
        return res.status(handled.status).json({ error: handled.error });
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

      await reconcileTokenBudget(reservedOrgId, reservedAmount, totalTokens);
      reconciled = true;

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
      if (reservedOrgId && !reconciled) {
        try {
          await releaseTokenBudget(reservedOrgId, reservedAmount);
        } catch (releaseErr) {
          console.error('[sessions/revise-text] failed to release token reservation', releaseErr);
        }
      }
      console.error('[sessions/revise-text]', err);
      return res.status(500).json({ error: 'REVISION_ERROR' });
    }
  }
);

// Create a targeted revision from an existing version while keeping the old version intact
router.post(
  '/:id/versions/:versionId/revise',
  validateUuidParam('id', 'INVALID_SESSION_ID'),
  validateUuidParam('versionId', 'INVALID_VERSION_ID'),
  validateBody(reviseLayoutSchema),
  async (req, res) => {
    const { layout2d, changeNote = null } = req.body;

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
      headers: agentHeaders(),
      body: JSON.stringify(authoritativeLayout),
      signal: AbortSignal.timeout(AGENT_VALIDATE_TIMEOUT_MS),
    });
    if (!agentRes.ok) {
      const text = await agentRes.text();
      console.error('[sessions/revise] agent validate rejected', agentRes.status, text);
      return res.status(422).json({ error: 'LAYOUT_SCHEMA_INVALID' });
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
router.get('/:id/compare', validateUuidParam('id', 'INVALID_SESSION_ID'), async (req, res) => {
  const { v1, v2 } = req.query;
  if (!v1 || !v2 || !isUuid(String(v1)) || !isUuid(String(v2))) {
    return res.status(400).json({ error: 'INVALID_VERSION_ID' });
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
