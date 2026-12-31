const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const db = require('./db');
const { getJwtSecret, getAgentInternalApiKey } = require('./utils/auth');
const authRouter = require('./routes/auth');
const projectsRouter = require('./routes/projects');
const roomsRouter = require('./routes/rooms');
const sessionsRouter = require('./routes/sessions');
const rendersRouter = require('./routes/renders');
const sharesRouter = require('./routes/shares');
const adminRouter = require('./routes/admin');
const uploadsRouter = require('./routes/uploads');
const catalogueRouter = require('./routes/catalogue');

// Fail fast at startup if JWT_SECRET or AGENT_INTERNAL_API_KEY is missing or shorter than 32 characters
getJwtSecret();
getAgentInternalApiKey();

const app = express();
const PORT = process.env.PORT || 4000;

// Configurable reverse-proxy trust (never trust all proxies)
const trustProxyRaw = (process.env.TRUST_PROXY || '').trim();
if (trustProxyRaw && trustProxyRaw !== 'false' && trustProxyRaw !== '0') {
  if (trustProxyRaw === 'true' || trustProxyRaw === '*') {
    throw new Error('TRUST_PROXY must not be "true" or "*"; specify a hop count or trusted IP/CIDR list');
  }
  if (/^\d+$/.test(trustProxyRaw)) {
    app.set('trust proxy', Number(trustProxyRaw));
  } else {
    app.set(
      'trust proxy',
      trustProxyRaw
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    );
  }
}

// Security headers (OWASP ASVS V14)
app.use(helmet());

// Restrictive CORS allowlist configured via CORS_ORIGIN (comma-separated)
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser / server-to-server requests with no Origin header
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      const err = new Error('CORS_ORIGIN_NOT_ALLOWED');
      err.status = 403;
      err.code = 'CORS_ORIGIN_NOT_ALLOWED';
      return callback(err);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Rate limiters (in-memory store: single-instance only; use a shared store like Redis before horizontal scaling)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Authenticated render-status polling must not hit the global limiter
  skip: (req) => req.method === 'GET' && req.path.startsWith('/api/renders/'),
  message: { error: 'RATE_LIMIT_EXCEEDED' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'TOO_MANY_AUTH_ATTEMPTS' },
});

const sharePublicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'RATE_LIMIT_EXCEEDED' },
});

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'AI_RATE_LIMIT_EXCEEDED' },
});

app.use(globalLimiter);

// Larger JSON body limit only for base64 room uploads; strict 1mb default everywhere else
app.use('/api/uploads/rooms', express.json({ limit: '15mb' }));
app.use(express.json({ limit: '1mb' }));

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'spacereviz-api',
    timestamp: new Date().toISOString(),
  });
});

app.get('/health/db', async (req, res) => {
  try {
    await db.query('SELECT 1');
    return res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('[health/db]', err);
    return res.status(500).json({ status: 'error', database: 'disconnected' });
  }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth', authRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/rooms', roomsRouter);
app.use('/api/sessions/:id/generate', aiLimiter);
app.use('/api/sessions/:id/versions/:versionId/revise-text', aiLimiter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/renders', rendersRouter);
app.use('/api/shares', sharePublicLimiter, sharesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/uploads', uploadsRouter);
app.use('/api/catalogue', catalogueRouter);

// Default 404 handler (deny by default for unknown routes)
app.use((req, res) => {
  return res.status(404).json({ error: 'NOT_FOUND' });
});

// Centralized error handler — never expose internal error messages or stack traces
app.use((err, req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'INVALID_JSON' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
  }
  if (err && err.code === 'CORS_ORIGIN_NOT_ALLOWED') {
    return res.status(403).json({ error: 'CORS_ORIGIN_NOT_ALLOWED' });
  }
  console.error('[unhandled_error]', err);
  return res.status(500).json({ error: 'INTERNAL_ERROR' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`SpaceReviz API listening on port ${PORT}`);
  });
}

module.exports = app;
