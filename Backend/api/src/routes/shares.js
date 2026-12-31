const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const {
  isValidShareToken,
  validateBody,
  validateUuidParam,
  createShareSchema,
} = require('../utils/validation');

const router = express.Router();
const STORAGE_ROOT = path.resolve(__dirname, '../../../storage');

function _hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function _resolveSafeStoragePath(storageKey) {
  if (!storageKey || typeof storageKey !== 'string') return null;
  if (path.isAbsolute(storageKey) || storageKey.includes('..') || storageKey.includes('\0')) {
    return null;
  }
  const resolved = path.resolve(STORAGE_ROOT, storageKey);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

// List share links for an authorised design session
router.get(
  '/session/:sessionId',
  requireAuth,
  validateUuidParam('sessionId', 'INVALID_SESSION_ID'),
  async (req, res) => {
  try {
    const result = await db.query(
      `SELECT sl.id, sl.session_id, sl.version_id, sl.expires_at, sl.revoked_at, sl.created_at
       FROM share_links sl
       JOIN design_sessions ds ON ds.id = sl.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE sl.session_id = $1 AND p.organisation_id = $2
       ORDER BY sl.created_at DESC`,
      [req.params.sessionId, req.user.organisationId]
    );
    return res.json({ shares: result.rows });
  } catch (err) {
    console.error('[shares]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Create a private share link for an approved design version owned by the user's organisation
router.post('/', requireAuth, validateBody(createShareSchema), async (req, res) => {
  const { sessionId, versionId, expiresInHours = 168 } = req.body;

  try {
    const versionRes = await db.query(
      `SELECT dv.id, dv.is_approved
       FROM design_versions dv
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE dv.id = $1 AND dv.session_id = $2 AND p.organisation_id = $3`,
      [versionId, sessionId, req.user.organisationId]
    );
    if (versionRes.rows.length === 0) {
      return res.status(404).json({ error: 'VERSION_NOT_FOUND' });
    }
    if (!versionRes.rows[0].is_approved) {
      return res.status(400).json({ error: 'VERSION_NOT_APPROVED_FOR_SHARING' });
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

    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'share_link_created', $3)`,
      [
        req.user.organisationId,
        req.user.userId,
        JSON.stringify({ shareId: insertRes.rows[0].id, sessionId, versionId }),
      ]
    );

    return res.status(201).json({
      share: insertRes.rows[0],
      shareToken: rawToken,
    });
  } catch (err) {
    console.error('[shares]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Public customer view: access shared design without login using token
router.get('/:token', async (req, res) => {
  if (!isValidShareToken(req.params.token)) {
    return res.status(400).json({ error: 'INVALID_SHARE_TOKEN' });
  }
  const tokenHash = _hashToken(req.params.token);
  try {
    const linkRes = await db.query(
      `SELECT sl.id, sl.session_id, sl.version_id, sl.expires_at, sl.revoked_at,
              dv.version_number, dv.layout_2d_json, dv.is_approved,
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
    if (!link.is_approved) {
      return res.status(403).json({ error: 'VERSION_NOT_APPROVED_FOR_SHARING' });
    }
    if (link.revoked_at) {
      return res.status(403).json({ error: 'SHARE_LINK_REVOKED' });
    }
    if (link.expires_at && new Date(link.expires_at) < new Date()) {
      return res.status(410).json({ error: 'SHARE_LINK_EXPIRED' });
    }

    const renderRes = await db.query(
      `SELECT id, status, output_360_keys, thumbnail_key, glb_key, walkthrough_meta_json, created_at
       FROM render_jobs
       WHERE version_id = $1 AND status = 'completed'
       ORDER BY created_at DESC LIMIT 1`,
      [link.version_id]
    );

    let render = null;
    if (renderRes.rows.length > 0) {
      const job = renderRes.rows[0];
      const keys = Array.isArray(job.output_360_keys) ? job.output_360_keys : [];
      render = {
        ...job,
        imageUrls: keys.map((k) => `/api/shares/${req.params.token}/assets?key=${encodeURIComponent(k)}`),
        thumbnailUrl: job.thumbnail_key
          ? `/api/shares/${req.params.token}/assets?key=${encodeURIComponent(job.thumbnail_key)}`
          : null,
        glbUrl: job.glb_key
          ? `/api/shares/${req.params.token}/assets?key=${encodeURIComponent(job.glb_key)}`
          : null,
        walkthroughMeta: job.walkthrough_meta_json || null,
      };
    }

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
      render,
    });
  } catch (err) {
    console.error('[shares]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Public customer render asset endpoint: serves ONLY approved render images belonging to this valid share token
router.get('/:token/assets', async (req, res) => {
  if (!isValidShareToken(req.params.token)) {
    return res.status(400).json({ error: 'INVALID_SHARE_TOKEN' });
  }
  const { key } = req.query;
  if (!key || typeof key !== 'string') {
    return res.status(400).json({ error: 'key query parameter is required' });
  }

  const resolvedPath = _resolveSafeStoragePath(key);
  if (!resolvedPath) {
    return res.status(400).json({ error: 'INVALID_STORAGE_KEY' });
  }

  const tokenHash = _hashToken(req.params.token);
  try {
    const linkRes = await db.query(
      `SELECT sl.version_id, sl.expires_at, sl.revoked_at, dv.is_approved
       FROM share_links sl
       JOIN design_versions dv ON dv.id = sl.version_id
       WHERE sl.token_hash = $1`,
      [tokenHash]
    );
    if (linkRes.rows.length === 0) {
      return res.status(404).json({ error: 'SHARE_LINK_NOT_FOUND' });
    }
    const link = linkRes.rows[0];
    if (!link.is_approved) {
      return res.status(403).json({ error: 'VERSION_NOT_APPROVED_FOR_SHARING' });
    }
    if (link.revoked_at) {
      return res.status(403).json({ error: 'SHARE_LINK_REVOKED' });
    }
    if (link.expires_at && new Date(link.expires_at) < new Date()) {
      return res.status(410).json({ error: 'SHARE_LINK_EXPIRED' });
    }

    const renderRes = await db.query(
      `SELECT output_360_keys, thumbnail_key, glb_key
       FROM render_jobs
       WHERE version_id = $1 AND status = 'completed'
       ORDER BY created_at DESC LIMIT 1`,
      [link.version_id]
    );
    if (renderRes.rows.length === 0) {
      return res.status(404).json({ error: 'RENDER_NOT_FOUND' });
    }

    const job = renderRes.rows[0];
    const allowedKeys = new Set([
      ...(Array.isArray(job.output_360_keys) ? job.output_360_keys : []),
      ...(job.thumbnail_key ? [job.thumbnail_key] : []),
      ...(job.glb_key ? [job.glb_key] : []),
    ]);

    if (!allowedKeys.has(key)) {
      return res.status(403).json({ error: 'ASSET_NOT_IN_SHARE' });
    }

    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'FILE_NOT_FOUND' });
    }

    // Allow cross-origin frontend apps to render approved share images & GLB walkthroughs
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (resolvedPath.toLowerCase().endsWith('.glb')) {
      res.type('model/gltf-binary');
    }
    return res.sendFile(resolvedPath);
  } catch (err) {
    console.error('[shares]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Revoke an active share link owned by the user's organisation
router.post('/:id/revoke', requireAuth, validateUuidParam('id', 'INVALID_SHARE_ID'), async (req, res) => {
  try {
    const result = await db.query(
      `UPDATE share_links sl
       SET revoked_at = NOW()
       FROM design_sessions ds
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE sl.session_id = ds.id
         AND sl.id = $1
         AND p.organisation_id = $2
         AND sl.revoked_at IS NULL
       RETURNING sl.id, sl.revoked_at`,
      [req.params.id, req.user.organisationId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'SHARE_LINK_NOT_FOUND_OR_ALREADY_REVOKED' });
    }
    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'share_link_revoked', $3)`,
      [req.user.organisationId, req.user.userId, JSON.stringify({ shareId: req.params.id })]
    );
    return res.json({ revoked: true, share: result.rows[0] });
  } catch (err) {
    console.error('[shares]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
