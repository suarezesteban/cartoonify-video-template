-- Cartoonify template — database schema.
-- Run once against your DATABASE_URL (Neon / Postgres):
--   psql "$DATABASE_URL" -f scripts/init.sql
-- Safe to re-run (everything is IF NOT EXISTS).

-- Video generations. `user_id` holds an anonymous per-browser id (this template
-- has no login), so each browser sees its own history and shareable /{uuid} links.
CREATE TABLE IF NOT EXISTS generations (
  id SERIAL PRIMARY KEY,
  uuid UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id VARCHAR(255) NOT NULL,
  video_url TEXT,
  source_video_url TEXT,
  character_name VARCHAR(255),
  character_image_url TEXT,
  aspect_ratio TEXT DEFAULT 'fill',
  source_video_aspect_ratio VARCHAR(10) DEFAULT 'fill',
  status VARCHAR(50) DEFAULT 'processing',
  run_id VARCHAR(255),
  error_message TEXT,
  cost_usd NUMERIC,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_generations_user_created
  ON generations (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generations_showcase
  ON generations (character_name, completed_at DESC)
  WHERE status = 'completed' AND video_url IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_generations_uuid ON generations (uuid);

-- User-generated reference characters (also scoped by the anonymous id).
CREATE TABLE IF NOT EXISTS reference_images (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT NOT NULL,
  sources JSONB,
  category TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reference_images_user_id
  ON reference_images (user_id);

-- Global per-character usage counter (drives popularity, not per-user).
CREATE TABLE IF NOT EXISTS character_usage (
  character_id TEXT PRIMARY KEY,
  usage_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_character_usage_count
  ON character_usage (usage_count DESC);
