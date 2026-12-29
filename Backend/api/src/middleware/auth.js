const { verifyToken } = require('../utils/auth');

/**
 * Require a valid Bearer JWT token on protected routes.
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'INVALID_OR_EXPIRED_TOKEN' });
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
