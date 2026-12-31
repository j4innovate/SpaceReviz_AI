const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const MIN_JWT_SECRET_LENGTH = 32;
const MIN_AGENT_API_KEY_LENGTH = 32;
const JWT_ISSUER = 'spacereviz-api';
const JWT_AUDIENCE = 'spacereviz-clients';
const JWT_ALGORITHM = 'HS256';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || !secret.trim()) {
    throw new Error('JWT_SECRET environment variable is required and must not be empty');
  }
  if (secret.trim().length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long`);
  }
  return secret;
}

function getAgentInternalApiKey() {
  const key = process.env.AGENT_INTERNAL_API_KEY;
  if (!key || !key.trim()) {
    throw new Error('AGENT_INTERNAL_API_KEY environment variable is required and must not be empty');
  }
  if (key.trim().length < MIN_AGENT_API_KEY_LENGTH) {
    throw new Error(`AGENT_INTERNAL_API_KEY must be at least ${MIN_AGENT_API_KEY_LENGTH} characters long`);
  }
  return key.trim();
}

/**
 * Hash a plaintext password using scrypt with a random 16-byte salt.
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verify a plaintext password against a stored scrypt hash.
 */
function verifyPassword(password, storedHash) {
  const [salt, key] = (storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

/**
 * Precomputed dummy hash used on unknown-email login attempts to reduce timing enumeration.
 */
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(24).toString('hex'));

/**
 * Sign a JWT token using jsonwebtoken with strict HS256, issuer, and audience claims.
 */
function signToken(payload, expiresInSeconds = 86400) {
  return jwt.sign(payload, getJwtSecret(), {
    algorithm: JWT_ALGORITHM,
    expiresIn: expiresInSeconds,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

/**
 * Verify and decode an HS256 JWT token using jsonwebtoken. Returns null if invalid or expired.
 */
function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    return jwt.verify(token, getJwtSecret(), {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch {
    return null;
  }
}

module.exports = {
  MIN_JWT_SECRET_LENGTH,
  MIN_AGENT_API_KEY_LENGTH,
  JWT_ISSUER,
  JWT_AUDIENCE,
  getJwtSecret,
  getAgentInternalApiKey,
  hashPassword,
  verifyPassword,
  DUMMY_PASSWORD_HASH,
  signToken,
  verifyToken,
};
