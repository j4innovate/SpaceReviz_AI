const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { getJwtSecret } = require('../utils/auth');

const router = express.Router();

router.use(requireAuth);

const STORAGE_ROOT = path.resolve(__dirname, '../../../storage');
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_EXT_MAP = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function _ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function _signStorageKey(storageKey, expiresAtMs) {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${storageKey}:${expiresAtMs}`)
    .digest('hex');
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

// Generate a short-lived signed URL for a private storage object
function buildSignedUrl(storageKey, ttlSeconds = 900) {
  const expiresAtMs = Date.now() + ttlSeconds * 1000;
  const sig = _signStorageKey(storageKey, expiresAtMs);
  return `/api/uploads/file?key=${encodeURIComponent(storageKey)}&expires=${expiresAtMs}&sig=${sig}`;
}

// Upload a room floor plan or optional photo (base64 payload) for an authorised room
router.post('/rooms/:roomId', async (req, res) => {
  const { roomId } = req.params;
  if (!UUID_REGEX.test(roomId)) {
    return res.status(400).json({ error: 'INVALID_ROOM_ID' });
  }

  const { kind, mimeType, dataBase64 } = req.body;
  if (!['floor_plan', 'photo'].includes(kind)) {
    return res.status(400).json({ error: 'kind must be "floor_plan" or "photo"' });
  }
  const ext = ALLOWED_EXT_MAP[mimeType];
  if (!ext) {
    return res.status(400).json({ error: 'INVALID_FILE_TYPE' });
  }
  if (!dataBase64 || typeof dataBase64 !== 'string') {
    return res.status(400).json({ error: 'dataBase64 is required' });
  }

  try {
    const roomCheck = await db.query(
      `SELECT r.id
       FROM rooms r
       JOIN projects p ON p.id = r.project_id
       WHERE r.id = $1 AND p.organisation_id = $2`,
      [roomId, req.user.organisationId]
    );
    if (roomCheck.rows.length === 0) {
      return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
    }

    const fileName = `${roomId}_${kind}_${Date.now()}.${ext}`;
    const storageKey = `rooms/${fileName}`;
    const destDir = path.join(STORAGE_ROOT, 'rooms');
    const destPath = _resolveSafeStoragePath(storageKey);
    if (!destPath) {
      return res.status(400).json({ error: 'INVALID_STORAGE_PATH' });
    }

    _ensureDir(destDir);
    const buffer = Buffer.from(dataBase64, 'base64');
    fs.writeFileSync(destPath, buffer);

    const column = kind === 'floor_plan' ? 'floor_plan_key' : 'photo_key';
    const updateRes = await db.query(
      `UPDATE rooms SET ${column} = $1 WHERE id = $2 RETURNING id, floor_plan_key, photo_key`,
      [storageKey, roomId]
    );

    return res.status(201).json({
      storageKey,
      signedUrl: buildSignedUrl(storageKey),
      room: updateRes.rows[0],
    });
  } catch (err) {
    console.error('[uploads]', err);
    return res.status(500).json({ error: 'UPLOAD_ERROR' });
  }
});

// Return a short-lived signed URL only for a storage key owned by the user's organisation
router.get('/signed-url', async (req, res) => {
  const { key } = req.query;
  if (!key || typeof key !== 'string' || !_resolveSafeStoragePath(key)) {
    return res.status(400).json({ error: 'INVALID_STORAGE_KEY' });
  }

  try {
    const ownedRes = await db.query(
      `SELECT r.id
       FROM rooms r
       JOIN projects p ON p.id = r.project_id
       WHERE p.organisation_id = $1 AND (r.floor_plan_key = $2 OR r.photo_key = $2)
       LIMIT 1`,
      [req.user.organisationId, key]
    );
    if (ownedRes.rows.length > 0) {
      return res.json({ signedUrl: buildSignedUrl(key) });
    }

    const renderOwnedRes = await db.query(
      `SELECT rj.id
       FROM render_jobs rj
       JOIN design_versions dv ON dv.id = rj.version_id
       JOIN design_sessions ds ON ds.id = dv.session_id
       JOIN rooms r ON r.id = ds.room_id
       JOIN projects p ON p.id = r.project_id
       WHERE p.organisation_id = $1
         AND (rj.thumbnail_key = $2 OR rj.output_360_keys ? $2)
       LIMIT 1`,
      [req.user.organisationId, key]
    );
    if (renderOwnedRes.rows.length === 0) {
      return res.status(404).json({ error: 'FILE_NOT_FOUND' });
    }

    return res.json({ signedUrl: buildSignedUrl(key) });
  } catch (err) {
    console.error('[uploads]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Serve a private file only when authenticated, signed, unexpired, and inside STORAGE_ROOT
router.get('/file', (req, res) => {
  const { key, expires, sig } = req.query;
  if (!key || !expires || !sig) {
    return res.status(400).json({ error: 'MISSING_SIGNED_PARAMETERS' });
  }

  const expiresNum = Number(expires);
  if (!Number.isFinite(expiresNum) || expiresNum < Date.now()) {
    return res.status(403).json({ error: 'SIGNED_URL_EXPIRED' });
  }

  const expectedSig = _signStorageKey(String(key), expiresNum);
  const sigBuf = Buffer.from(String(sig));
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return res.status(403).json({ error: 'INVALID_SIGNATURE' });
  }

  const resolvedPath = _resolveSafeStoragePath(String(key));
  if (!resolvedPath || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'FILE_NOT_FOUND' });
  }

  // Allow cross-origin frontend apps to render private signed images/assets
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  return res.sendFile(resolvedPath);
});

module.exports = router;
