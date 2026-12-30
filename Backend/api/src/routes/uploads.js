const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const STORAGE_ROOT = path.resolve(__dirname, '../../../storage');
const SIGNING_SECRET = process.env.JWT_SECRET || 'spacereviz_dev_secret_key';

function _ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function _signStorageKey(storageKey, expiresAtMs) {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${storageKey}:${expiresAtMs}`)
    .digest('hex');
}

// Generate a short-lived signed URL for a private storage object
function buildSignedUrl(storageKey, ttlSeconds = 900) {
  const expiresAtMs = Date.now() + ttlSeconds * 1000;
  const sig = _signStorageKey(storageKey, expiresAtMs);
  return `/api/uploads/file?key=${encodeURIComponent(storageKey)}&expires=${expiresAtMs}&sig=${sig}`;
}

// Upload a room floor plan or optional photo (base64 payload) and attach to room
router.post('/rooms/:roomId', requireAuth, async (req, res) => {
  const { kind, mimeType, dataBase64 } = req.body;
  if (!['floor_plan', 'photo'].includes(kind)) {
    return res.status(400).json({ error: 'kind must be "floor_plan" or "photo"' });
  }
  if (!dataBase64) {
    return res.status(400).json({ error: 'dataBase64 is required' });
  }

  const extMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  };
  const ext = extMap[mimeType] || 'bin';
  const fileName = `${req.params.roomId}_${kind}_${Date.now()}.${ext}`;
  const storageKey = `rooms/${fileName}`;
  const destDir = path.join(STORAGE_ROOT, 'rooms');
  const destPath = path.join(destDir, fileName);

  try {
    _ensureDir(destDir);
    const buffer = Buffer.from(dataBase64, 'base64');
    fs.writeFileSync(destPath, buffer);

    const column = kind === 'floor_plan' ? 'floor_plan_key' : 'photo_key';
    const updateRes = await db.query(
      `UPDATE rooms SET ${column} = $1 WHERE id = $2 RETURNING id, floor_plan_key, photo_key`,
      [storageKey, req.params.roomId]
    );
    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'ROOM_NOT_FOUND' });
    }

    return res.status(201).json({
      storageKey,
      signedUrl: buildSignedUrl(storageKey),
      room: updateRes.rows[0],
    });
  } catch (err) {
    return res.status(500).json({ error: 'UPLOAD_ERROR', message: err.message });
  }
});

// Return a short-lived signed URL for an existing storage key
router.get('/signed-url', requireAuth, (req, res) => {
  const { key } = req.query;
  if (!key) {
    return res.status(400).json({ error: 'key query parameter is required' });
  }
  return res.json({ signedUrl: buildSignedUrl(String(key)) });
});

// Serve a private file only when signature and expiry are valid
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

  const resolvedPath = path.resolve(STORAGE_ROOT, String(key));
  if (!resolvedPath.startsWith(STORAGE_ROOT) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'FILE_NOT_FOUND' });
  }

  return res.sendFile(resolvedPath);
});

module.exports = router;
