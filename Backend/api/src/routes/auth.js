const express = require('express');
const db = require('../db');
const { hashPassword, verifyPassword, signToken } = require('../utils/auth');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const PUBLIC_REGISTER_ROLES = ['builder', 'staff', 'designer'];

// Register a new user in a newly created organisation (admin and joining existing orgs are disallowed)
router.post('/register', async (req, res) => {
  const { name, email, password, role = 'builder', organisationName = null } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email, and password are required' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'PASSWORD_TOO_SHORT', message: 'Password must be at least 8 characters' });
  }
  if (role === 'admin') {
    return res.status(403).json({ error: 'ADMIN_REGISTRATION_FORBIDDEN' });
  }
  if (!PUBLIC_REGISTER_ROLES.includes(role)) {
    return res.status(400).json({ error: 'INVALID_ROLE' });
  }

  try {
    const orgLabel = (organisationName && String(organisationName).trim()) || `${String(name).trim()} Organisation`;
    const orgRes = await db.query(
      'INSERT INTO organisations (name) VALUES ($1) RETURNING id',
      [orgLabel]
    );
    const orgId = orgRes.rows[0].id;

    const passwordHash = hashPassword(password);
    const userRes = await db.query(
      `INSERT INTO users (organisation_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, organisation_id, name, email, role, created_at`,
      [orgId, name, email.toLowerCase().trim(), passwordHash, role]
    );

    const user = userRes.rows[0];
    const token = signToken({
      userId: user.id,
      organisationId: user.organisation_id,
      role: user.role,
    });

    return res.status(201).json({ user, token });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });
    }
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Login with email and password
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  try {
    const result = await db.query(
      'SELECT id, organisation_id, name, email, password_hash, role FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }

    const user = result.rows[0];
    if (!verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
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
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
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
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

module.exports = router;
