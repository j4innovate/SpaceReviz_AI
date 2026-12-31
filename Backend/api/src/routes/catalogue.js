const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { validateBody, createCatalogueSchema } = require('../utils/validation');

const router = express.Router();

router.use(requireAuth);

// List approved catalogue items (optionally filtered by category or theme)
router.get('/', async (req, res) => {
  const { category, theme } = req.query;
  try {
    const conditions = ["approval_status = 'approved'"];
    const params = [];

    if (category) {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }
    if (theme) {
      params.push(theme);
      conditions.push(`theme = $${params.length}`);
    }

    const sql = `SELECT id, category, name, theme, dimensions_json, asset_key, price_band
                 FROM catalogue_items
                 WHERE ${conditions.join(' AND ')}
                 ORDER BY category, name`;
    const result = await db.query(sql, params);
    return res.json({ items: result.rows });
  } catch (err) {
    console.error('[catalogue]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

// Submit a new catalogue item (defaults to pending until admin approval)
router.post('/', validateBody(createCatalogueSchema), async (req, res) => {
  const { category, name, theme = null, dimensions = null, assetKey = null, licenceType = null, priceBand = null } = req.body;
  try {
    const result = await db.query(
      `INSERT INTO catalogue_items (category, name, theme, dimensions_json, asset_key, licence_type, price_band, approval_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id, category, name, theme, approval_status, created_at`,
      [category, name, theme, dimensions ? JSON.stringify(dimensions) : null, assetKey, licenceType, priceBand]
    );
    return res.status(201).json({ item: result.rows[0] });
  } catch (err) {
    console.error('[catalogue]', err);
    return res.status(500).json({ error: 'DATABASE_ERROR' });
  }
});

module.exports = router;
