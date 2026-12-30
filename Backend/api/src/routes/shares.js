const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

function _hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// Create a private share link for an approved design version
router.post('/', requireAuth, async (req, res) => {
  const { sessionId, versionId, expiresInHours = 168 } = req.body;
  if (!sessionId || !versionId) {
    return res.status(400).json({ error: 'sessionId and versionId are required' });
  }

  try {
    const versionRes = await db.query(
      'SELECT id, is_approved FROM design_versions WHERE id = $1 AND session_id = $2',
      [versionId, sessionId]
    );
    if (versionRes.rows.length === 0) {
      return res.status(404).json({ error: 'VERSION_NOT_FOUND' });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = _hashToken(rawToken);
    const expiresAt = expiresInHours ? new Date(Date.now() + expiresInHours * 3600 * 1000) : null;

    const insertRes = await db.query(
      `INSERT INTO share_links (session_id, version_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id, session_id, version_id, expires_at, created_at`,
      [sessionId, versionId, tokenHash, expiresAt]
    );

    return res.status(201).json({
      share: insertRes.rows[0],
      shareToken: rawToken,
    });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Public customer view: access shared design without login using token
router.get('/:token', async (req, res) => {
  const tokenHash = _hashToken(req.params.token);
  try {
    const linkRes = await db.query(
      `SELECT sl.id, sl.session_id, sl.version_id, sl.expires_at, sl.revoked_at,
              dv.version_number, dv.layout_2d_json,
              r.name AS room_name, r.room_type, r.length, r.width, r.height, p.unit_system
       FROM share_links sl
       JOIN design_versions dv ON dv.id = sl.version_id
       JOIN design_sessions ds ON ds.id = sl.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE sl.token_hash = $1`,
      [tokenHash]
    );

    if (linkRes.rows.length === 0) {
      return res.status(404).json({ error: 'SHARE_LINK_NOT_FOUND' });
    }

    const link = linkRes.rows[0];
    if (link.revoked_at) {
      return res.status(403).json({ error: 'SHARE_LINK_REVOKED' });
    }
    if (link.expires_at && new Date(link.expires_at) < new Date()) {
      return res.status(410).json({ error: 'SHARE_LINK_EXPIRED' });
    }

    const renderRes = await db.query(
      `SELECT id, status, output_360_keys, thumbnail_key, created_at
       FROM render_jobs
       WHERE version_id = $1 AND status = 'completed'
       ORDER BY created_at DESC LIMIT 1`,
      [link.version_id]
    );

    return res.json({
      room: {
        name: link.room_name,
        roomType: link.room_type,
        length: link.length,
        width: link.width,
        height: link.height,
        unitSystem: link.unit_system,
      },
      versionNumber: link.version_number,
      layout2d: link.layout_2d_json,
      render: renderRes.rows[0] || null,
    });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Revoke an active share link
router.post('/:id/revoke', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `UPDATE share_links SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL
       RETURNING id, revoked_at`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'SHARE_LINK_NOT_FOUND_OR_ALREADY_REVOKED' });
    }
    return res.json({ revoked: true, share: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

module.exports = router;
