const express = require('express');
const db = require('../db');

const router = express.Router();

// List rooms inside a project
router.get('/project/:projectId', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, project_id, name, room_type, length, width, height, doors_json, windows_json, features_confirmed, created_at
       FROM rooms WHERE project_id = $1 ORDER BY created_at DESC`,
      [req.params.projectId]
    );
    return res.json({ rooms: result.rows });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Create a room with measurements
router.post('/', async (req, res) => {
  const {
    projectId,
    name,
    roomType,
    length,
    width,
    height,
    doors = [],
    windows = [],
  } = req.body;

  if (!projectId || !name || !roomType || !length || !width || !height) {
    return res.status(400).json({
      error: 'projectId, name, roomType, length, width, and height are required',
    });
  }

  try {
    const result = await db.query(
      `INSERT INTO rooms (project_id, name, room_type, length, width, height, doors_json, windows_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, project_id, name, room_type, length, width, height, doors_json, windows_json, features_confirmed, created_at`,
      [projectId, name, roomType, length, width, height, JSON.stringify(doors), JSON.stringify(windows)]
    );
    return res.status(201).json({ room: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

module.exports = router;
