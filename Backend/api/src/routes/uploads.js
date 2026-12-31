const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { getJwtSecret } = require('../utils/auth');
const { validateBody, validateUuidParam, uploadRoomSchema } = require('../utils/validation');

const router = express.Router();

router.use(requireAuth);

const STORAGE_ROOT = path.resolve(__dirname, '../../../storage');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB decoded limit
const ALLOWED_EXT_MAP = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function _matchesMagicBytes(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  switch (mimeType) {
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    default:
      return false;
  }
}

async function _isKeyOwnedByOrg(organisationId, key) {
  const ownedRes = await db.query(
    `SELECT r.id
     FROM rooms r
     JOIN projects p ON p.id = r.project_id
     WHERE p.organisation_id = $1 AND (r.floor_plan_key = $2 OR r.photo_key = $2)
     LIMIT 1`,
    [organisationId, key]
  );
  if (ownedRes.rows.length > 0) return true;

  const renderOwnedRes = await db.query(
    `SELECT rj.id
     FROM render_jobs rj
     JOIN design_versions dv ON dv.id = rj.version_id
     JOIN design_sessions ds ON ds.id = dv.session_id
     JOIN rooms r ON r.id = ds.room_id
     JOIN projects p ON p.id = r.project_id
     WHERE p.organisation_id = $1
       AND (rj.thumbnail_key = $2 OR rj.glb_key = $2 OR rj.output_360_keys ? $2)
     LIMIT 1`,
    [organisationId, key]
  );
  return renderOwnedRes.rows.length > 0;
}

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
router.post(
  '/rooms/:roomId',
  validateUuidParam('roomId', 'INVALID_ROOM_ID'),
  validateBody(uploadRoomSchema),
  async (req, res) => {
    const { roomId } = req.params;
    const { kind, mimeType, dataBase64 } = req.body;
    const ext = ALLOWED_EXT_MAP[mimeType];

    // Strip optional whitespace and enforce strict base64 format
    const normalizedBase64 = dataBase64.replace(/\s+/g, '');
    if (!normalizedBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(normalizedBase64) || normalizedBase64.length % 4 !== 0) {
      return res.status(400).json({ error: 'INVALID_BASE64' });
    }

    const buffer = Buffer.from(normalizedBase64, 'base64');
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ error: 'FILE_TOO_LARGE' });
    }
    if (!_matchesMagicBytes(buffer, mimeType)) {
      return res.status(400).json({ error: 'INVALID_FILE_CONTENT' });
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
  }
);

// Return a short-lived signed URL only for a storage key owned by the user's organisation
router.get('/signed-url', async (req, res) => {
  const { key } = req.query;
  if (!key || typeof key !== 'string' || !_resolveSafeStoragePath(key)) {
    return res.status(400).json({ error: 'INVALID_STORAGE_KEY' });
  }

  try {
    const owned = await _isKeyOwnedByOrg(req.user.organisationId, key);
    if (!owned) {
      return res.status(404).json({ error: 'FILE_NOT_FOUND' });
    }
    return res.json({ signedUrl: buildSignedUrl(key) });
  } catch (err) {
    console.error('[uploads]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Serve a private file only when authenticated, signed, unexpired, owned by org, and inside STORAGE_ROOT
router.get('/file', async (req, res) => {
  const { key, expires, sig } = req.query;
  if (!key || !expires || !sig) {
    return res.status(400).json({ error: 'MISSING_SIGNED_PARAMETERS' });
  }

  const keyStr = String(key);
  const resolvedPath = _resolveSafeStoragePath(keyStr);
  if (!resolvedPath) {
    return res.status(400).json({ error: 'INVALID_STORAGE_KEY' });
  }

  const expiresNum = Number(expires);
  if (!Number.isFinite(expiresNum) || expiresNum < Date.now()) {
    return res.status(403).json({ error: 'SIGNED_URL_EXPIRED' });
  }

  const expectedSig = _signStorageKey(keyStr, expiresNum);
  const sigBuf = Buffer.from(String(sig));
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return res.status(403).json({ error: 'INVALID_SIGNATURE' });
  }

  try {
    const owned = await _isKeyOwnedByOrg(req.user.organisationId, keyStr);
    if (!owned) {
      return res.status(404).json({ error: 'FILE_NOT_FOUND' });
    }
  } catch (err) {
    console.error('[uploads]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }

  if (!fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'FILE_NOT_FOUND' });
  }

  // Allow cross-origin frontend apps to render private signed images/assets
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (resolvedPath.toLowerCase().endsWith('.glb')) {
    res.type('model/gltf-binary');
  }
  return res.sendFile(resolvedPath);
});

module.exports = router;
