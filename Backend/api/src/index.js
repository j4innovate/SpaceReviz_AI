const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');

const db = require('./db');
const { getJwtSecret } = require('./utils/auth');
const authRouter = require('./routes/auth');
const projectsRouter = require('./routes/projects');
const roomsRouter = require('./routes/rooms');
const sessionsRouter = require('./routes/sessions');
const rendersRouter = require('./routes/renders');
const sharesRouter = require('./routes/shares');
const adminRouter = require('./routes/admin');
const uploadsRouter = require('./routes/uploads');
const catalogueRouter = require('./routes/catalogue');

// Fail fast at startup if JWT_SECRET is missing
getJwtSecret();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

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
    return res.status(500).json({ status: 'error', database: 'disconnected', message: err.message });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/rooms', roomsRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/renders', rendersRouter);
app.use('/api/shares', sharesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/uploads', uploadsRouter);
app.use('/api/catalogue', catalogueRouter);

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`SpaceReviz API listening on port ${PORT}`);
  });
}

module.exports = app;
