const express = require('express');
const db = require('../db');

const router = express.Router();

// List projects for an organisation
router.get('/', async (req, res) => {
  const { organisationId } = req.query;
  if (!organisationId) {
    return res.status(400).json({ error: 'organisationId query parameter is required' });
  }
  try {
    const result = await db.query(
      'SELECT id, organisation_id, name, unit_system, created_at FROM projects WHERE organisation_id = $1 ORDER BY created_at DESC',
      [organisationId]
    );
    return res.json({ projects: result.rows });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

// Create a new project
router.post('/', async (req, res) => {
  const { organisationId, name, unitSystem = 'feet', createdBy = null } = req.body;
  if (!organisationId || !name) {
    return res.status(400).json({ error: 'organisationId and name are required' });
  }
  if (!['feet', 'metres'].includes(unitSystem)) {
    return res.status(400).json({ error: 'unitSystem must be "feet" or "metres"' });
  }
  try {
    const result = await db.query(
      `INSERT INTO projects (organisation_id, name, unit_system, created_by)
       VALUES ($1, $2, $3, $4)
       RETURNING id, organisation_id, name, unit_system, created_at`,
      [organisationId, name, unitSystem, createdBy]
    );
    return res.status(201).json({ project: result.rows[0] });
  } catch (err) {
    return res.status(500).json({ error: 'DATABASE_ERROR', message: err.message });
  }
});

module.exports = router;
