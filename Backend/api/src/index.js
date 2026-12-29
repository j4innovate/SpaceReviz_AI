const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');

const db = require('./db');
const authRouter = require('./routes/auth');
const projectsRouter = require('./routes/projects');
const roomsRouter = require('./routes/rooms');
const sessionsRouter = require('./routes/sessions');
const rendersRouter = require('./routes/renders');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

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

app.listen(PORT, () => {
  console.log(`SpaceReviz API listening on port ${PORT}`);
});
