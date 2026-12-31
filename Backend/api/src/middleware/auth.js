const db = require('../db');
const { verifyToken } = require('../utils/auth');

/**
 * Require a valid Bearer JWT token and an active organisation on protected routes.
 */
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'INVALID_OR_EXPIRED_TOKEN' });
  }

  try {
    if (payload.organisationId) {
      const orgRes = await db.query(
        'SELECT is_active FROM organisations WHERE id = $1',
        [payload.organisationId]
      );
      if (orgRes.rows.length === 0 || !orgRes.rows[0].is_active) {
        return res.status(403).json({ error: 'ORGANISATION_INACTIVE' });
      }
    } else if (payload.role !== 'admin') {
      return res.status(403).json({ error: 'ORGANISATION_INACTIVE' });
    }
  } catch (err) {
    console.error('[requireAuth]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }

  req.user = payload;
  return next();
}

/**
 * Restrict route access to specific user roles.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'FORBIDDEN' });
    }
    return next();
  };
}

module.exports = {
  requireAuth,
  requireRole,
};
