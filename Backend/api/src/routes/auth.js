const express = require('express');
const db = require('../db');
const { hashPassword, verifyPassword, DUMMY_PASSWORD_HASH, signToken } = require('../utils/auth');
const { requireAuth } = require('../middleware/auth');
const { validateBody, registerSchema, loginSchema } = require('../utils/validation');

const router = express.Router();
const PUBLIC_REGISTER_ROLES = ['builder', 'staff', 'designer'];
const MAX_PASSWORD_LENGTH = 128;

// Register a new user in a newly created organisation (admin and joining existing orgs are disallowed)
router.post('/register', validateBody(registerSchema), async (req, res) => {
  const { name, email, password, role = 'builder', organisationName = null } = req.body;
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'PASSWORD_TOO_SHORT', message: 'Password must be at least 8 characters' });
  }
  if (String(password).length > MAX_PASSWORD_LENGTH) {
    return res.status(400).json({ error: 'PASSWORD_TOO_LONG', message: `Password must be at most ${MAX_PASSWORD_LENGTH} characters` });
  }
  if (role === 'admin') {
    return res.status(403).json({ error: 'ADMIN_REGISTRATION_FORBIDDEN' });
  }
  if (!PUBLIC_REGISTER_ROLES.includes(role)) {
    return res.status(400).json({ error: 'INVALID_ROLE' });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const orgLabel = (organisationName && String(organisationName).trim()) || `${String(name).trim()} Organisation`;
    const orgRes = await client.query(
      'INSERT INTO organisations (name) VALUES ($1) RETURNING id',
      [orgLabel]
    );
    const orgId = orgRes.rows[0].id;

    const passwordHash = hashPassword(password);
    const userRes = await client.query(
      `INSERT INTO users (organisation_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, organisation_id, name, email, role, created_at`,
      [orgId, name, email.toLowerCase().trim(), passwordHash, role]
    );
    await client.query('COMMIT');

    const user = userRes.rows[0];
    const token = signToken({
      userId: user.id,
      organisationId: user.organisation_id,
      role: user.role,
    });

    return res.status(201).json({ user, token });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('[auth/register] rollback failed', rollbackErr);
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });
    }
    console.error('[auth/register]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  } finally {
    client.release();
  }
});

// Login with email and password
router.post('/login', validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body;
  if (String(password).length > MAX_PASSWORD_LENGTH) {
    return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
  }

  try {
    const result = await db.query(
      `SELECT u.id, u.organisation_id, u.name, u.email, u.password_hash, u.role, o.is_active AS org_is_active
       FROM users u
       LEFT JOIN organisations o ON o.id = u.organisation_id
       WHERE u.email = $1`,
      [email.toLowerCase().trim()]
    );
    if (result.rows.length === 0) {
      // Run scrypt against dummy hash so response timing is closer to a real password check
      verifyPassword(String(password), DUMMY_PASSWORD_HASH);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }

    const user = result.rows[0];
    if (!verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }

    if (user.organisation_id && !user.org_is_active) {
      return res.status(403).json({ error: 'ORGANISATION_INACTIVE' });
    }

    const token = signToken({
      userId: user.id,
      organisationId: user.organisation_id,
      role: user.role,
    });

    return res.json({
      user: {
        id: user.id,
        organisation_id: user.organisation_id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      token,
    });
  } catch (err) {
    console.error('[auth/login]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Return current authenticated user profile
router.get('/me', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, organisation_id, name, email, role, created_at FROM users WHERE id = $1',
      [req.user.userId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'USER_NOT_FOUND' });
    }
    return res.json({ user: result.rows[0] });
  } catch (err) {
    console.error('[auth/me]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
