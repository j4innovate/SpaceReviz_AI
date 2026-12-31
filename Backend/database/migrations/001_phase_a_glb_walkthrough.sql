-- Phase A Migration: Add GLB walkthrough asset key and scene metadata to render_jobs
-- Preserves all existing rows and output_360_keys.

ALTER TABLE render_jobs
    ADD COLUMN IF NOT EXISTS glb_key TEXT;

ALTER TABLE render_jobs
    ADD COLUMN IF NOT EXISTS walkthrough_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb;
