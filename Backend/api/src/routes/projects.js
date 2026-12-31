const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

// Dashboard summary: organisation quota, project count, and render job counts
router.get('/summary', async (req, res) => {
  try {
    const [orgRes, projRes, jobsRes] = await Promise.all([
      db.query('SELECT id, name, token_limit, tokens_used, is_active FROM organisations WHERE id = $1', [
        req.user.organisationId,
      ]),
      db.query('SELECT COUNT(*)::int AS total_projects FROM projects WHERE organisation_id = $1', [
        req.user.organisationId,
      ]),
      db.query(
        `SELECT
           COUNT(*) FILTER (WHERE rj.status IN ('queued', 'running'))::int AS active_jobs,
           COUNT(*) FILTER (WHERE rj.status = 'completed')::int AS completed_jobs,
           COUNT(*) FILTER (WHERE rj.status = 'failed')::int AS failed_jobs
         FROM render_jobs rj
         JOIN design_versions dv ON dv.id = rj.version_id
         JOIN design_sessions ds ON ds.id = dv.session_id
         JOIN rooms r ON r.id = ds.room_id
         JOIN projects p ON p.id = r.project_id
         WHERE p.organisation_id = $1`,
        [req.user.organisationId]
      ),
    ]);
    return res.json({
      organisation: orgRes.rows[0] || null,
      totalProjects: projRes.rows[0].total_projects,
      jobs: jobsRes.rows[0],
    });
  } catch (err) {
    console.error('[projects]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// List projects belonging strictly to the logged-in user's organisation
router.get('/', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, organisation_id, name, unit_system, created_at FROM projects WHERE organisation_id = $1 ORDER BY created_at DESC',
      [req.user.organisationId]
    );
    return res.json({ projects: result.rows });
  } catch (err) {
    console.error('[projects]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Create a new project inside the logged-in user's organisation
router.post('/', async (req, res) => {
  const { name, unitSystem = 'feet' } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }
  if (!['feet', 'metres'].includes(unitSystem)) {
    return res.status(400).json({ error: 'unitSystem must be "feet" or "metres"' });
  }
  try {
    const result = await db.query(
      `INSERT INTO projects (organisation_id, name, unit_system, created_by)
       VALUES ($1, $2, $3, $4)
       RETURNING id, organisation_id, name, unit_system, created_at`,
      [req.user.organisationId, name, unitSystem, req.user.userId]
    );
    return res.status(201).json({ project: result.rows[0] });
  } catch (err) {
    console.error('[projects]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
