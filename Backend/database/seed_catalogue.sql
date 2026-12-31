-- Initial Interior Materials & Furniture Seed Data (Section 5 of Architecture Blueprint)

INSERT INTO catalogue_items (category, name, theme, dimensions_json, licence_type, price_band, approval_status)
VALUES
  ('wall_finish', 'Putty and Matte Paint', 'Modern', NULL, 'CC0', 'budget', 'approved'),
  ('wall_finish', 'Textured Accent Wall', 'Luxury', NULL, 'CC0', 'premium', 'approved'),
  ('wall_finish', 'Wooden Fluted Wall Panel', 'Indian', NULL, 'CC0', 'mid', 'approved'),
  ('floor', 'Vitrified Tile Glossy', 'Modern', NULL, 'CC0', 'budget', 'approved'),
  ('floor', 'Italian Marble', 'Luxury', NULL, 'CC0', 'premium', 'approved'),
  ('floor', 'Warm Oak Wood Plank', 'Minimal', NULL, 'CC0', 'mid', 'approved'),
  ('wood_laminate', 'Natural Teak', 'Indian', NULL, 'CC0', 'mid', 'approved'),
  ('wood_laminate', 'Dark Walnut Matte', 'Modern', NULL, 'CC0', 'mid', 'approved'),
  ('fabric', 'Beige Linen', 'Minimal', NULL, 'CC0', 'mid', 'approved'),
  ('fabric', 'Royal Velvet', 'Luxury', NULL, 'CC0', 'premium', 'approved'),
  ('pop_ceiling', 'Plain False Ceiling', 'Minimal', NULL, 'CC0', 'budget', 'approved'),
  ('pop_ceiling', 'Cove Light Perimeter', 'Modern', NULL, 'CC0', 'mid', 'approved'),
  ('lighting', 'Warm Evening 3000K', 'Indian', NULL, 'CC0', 'mid', 'approved'),
  ('lighting', 'Neutral Daylight 4000K', 'Modern', NULL, 'CC0', 'budget', 'approved'),
  ('furniture', '3-Seater Modern Sofa', 'Modern', '{"width": 6.5, "depth": 3.0, "height": 2.8}', 'CC0', 'mid', 'approved'),
  ('furniture', 'Compact Coffee Table', 'Modern', '{"width": 3.5, "depth": 2.0, "height": 1.5}', 'CC0', 'budget', 'approved'),
  ('furniture', 'TV Unit Console', 'Modern', '{"width": 6.0, "depth": 1.5, "height": 2.0}', 'CC0', 'mid', 'approved'),
  ('furniture', 'Wall-Mounted Pooja Mandir', 'Indian', '{"width": 2.5, "depth": 1.5, "height": 4.0}', 'CC0', 'mid', 'approved');
