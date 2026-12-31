const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// All admin routes require J4_Innovate admin role
router.use(requireAuth, requireRole('admin'));

// Admin dashboard summary: users, organisations, failed jobs, and total render cost
router.get('/dashboard', async (req, res) => {
  try {
    const [usersRes, orgsRes, jobsRes] = await Promise.all([
      db.query('SELECT COUNT(*)::int AS total_users FROM users'),
      db.query('SELECT COUNT(*)::int AS total_organisations, COALESCE(SUM(tokens_used), 0)::int AS total_tokens_used FROM organisations'),
      db.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_jobs,
           COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_jobs,
           COALESCE(SUM(estimated_cost_usd), 0)::numeric(10, 4) AS total_cost_usd
         FROM render_jobs`
      ),
    ]);

    return res.json({
      users: usersRes.rows[0].total_users,
      organisations: orgsRes.rows[0].total_organisations,
      totalTokensUsed: orgsRes.rows[0].total_tokens_used,
      failedJobs: jobsRes.rows[0].failed_jobs,
      completedJobs: jobsRes.rows[0].completed_jobs,
      totalCostUsd: jobsRes.rows[0].total_cost_usd,
    });
  } catch (err) {
    console.error('[admin]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// List organisations with usage and limits
router.get('/organisations', async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, name, token_limit, tokens_used, is_active, created_at FROM organisations ORDER BY created_at DESC'
    );
    return res.json({ organisations: result.rows });
  } catch (err) {
    console.error('[admin]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Update organisation token limit or active status
router.patch('/organisations/:id/limits', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'INVALID_ORGANISATION_ID' });
  }
  const { tokenLimit, isActive } = req.body;
  if (tokenLimit !== undefined && tokenLimit !== null && (!Number.isInteger(tokenLimit) || tokenLimit < 0)) {
    return res.status(400).json({ error: 'INVALID_TOKEN_LIMIT' });
  }
  if (isActive !== undefined && isActive !== null && typeof isActive !== 'boolean') {
    return res.status(400).json({ error: 'INVALID_IS_ACTIVE' });
  }
  try {
    const result = await db.query(
      `UPDATE organisations
       SET token_limit = COALESCE($1, token_limit),
           is_active = COALESCE($2, is_active)
       WHERE id = $3
       RETURNING id, name, token_limit, tokens_used, is_active`,
      [tokenLimit ?? null, isActive ?? null, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'ORGANISATION_NOT_FOUND' });
    }
    await db.query(
      `INSERT INTO audit_logs (organisation_id, actor_id, action, metadata)
       VALUES ($1, $2, 'admin_updated_org_limits', $3)`,
      [req.params.id, req.user.userId, JSON.stringify({ tokenLimit, isActive })]
    );
    return res.json({ organisation: result.rows[0] });
  } catch (err) {
    console.error('[admin]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// List render jobs (optionally filtered by status)
router.get('/render-jobs', async (req, res) => {
  const { status } = req.query;
  try {
    const result = status
      ? await db.query('SELECT * FROM render_jobs WHERE status = $1 ORDER BY created_at DESC LIMIT 100', [status])
      : await db.query('SELECT * FROM render_jobs ORDER BY created_at DESC LIMIT 100');
    return res.json({ jobs: result.rows });
  } catch (err) {
    console.error('[admin]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Retry a failed render job
router.post('/render-jobs/:id/retry', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'INVALID_JOB_ID' });
  }
  try {
    const result = await db.query(
      `UPDATE render_jobs
       SET status = 'queued', retry_count = retry_count + 1, error_message = NULL, updated_at = NOW()
       WHERE id = $1 AND status = 'failed'
       RETURNING id, status, retry_count`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'FAILED_JOB_NOT_FOUND' });
    }
    return res.json({ retried: true, job: result.rows[0] });
  } catch (err) {
    console.error('[admin]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// List furniture and material catalogue items
router.get('/catalogue', async (req, res) => {
  const { status } = req.query;
  try {
    const result = status
      ? await db.query('SELECT id, category, name, theme, licence_type, price_band, approval_status, created_at FROM catalogue_items WHERE approval_status = $1 ORDER BY created_at DESC', [status])
      : await db.query('SELECT id, category, name, theme, licence_type, price_band, approval_status, created_at FROM catalogue_items ORDER BY created_at DESC');
    return res.json({ items: result.rows });
  } catch (err) {
    console.error('[admin]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Approve or reject a pending catalogue item after licence, size, and price check
router.patch('/catalogue/:id/approval', async (req, res) => {
  if (!UUID_RE.test(req.params.id)) {
    return res.status(400).json({ error: 'INVALID_CATALOGUE_ITEM_ID' });
  }
  const { approvalStatus } = req.body;
  if (!['approved', 'rejected'].includes(approvalStatus)) {
    return res.status(400).json({ error: 'approvalStatus must be "approved" or "rejected"' });
  }
  try {
    const result = await db.query(
      `UPDATE catalogue_items SET approval_status = $1 WHERE id = $2
       RETURNING id, category, name, approval_status`,
      [approvalStatus, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'CATALOGUE_ITEM_NOT_FOUND' });
    }
    return res.json({ item: result.rows[0] });
  } catch (err) {
    console.error('[admin]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
