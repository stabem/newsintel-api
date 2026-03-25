CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY,
  user_key TEXT NOT NULL UNIQUE,
  x_user_id TEXT,
  x_username TEXT,
  country_code CHAR(2),
  languages TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  bias_spectrum JSONB NOT NULL DEFAULT '{"left":0.33,"center":0.34,"right":0.33}'::jsonb,
  profile_provider TEXT NOT NULL DEFAULT 'manual',
  following_count INT,
  last_synced_at TIMESTAMPTZ,
  sync_version INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS source_registry (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  homepage_url TEXT,
  rss_url TEXT,
  country_code CHAR(2),
  language VARCHAR(8),
  bias_label TEXT NOT NULL DEFAULT 'unknown',
  reliability_score NUMERIC(4,3) NOT NULL DEFAULT 0.8,
  enabled BOOLEAN NOT NULL DEFAULT true,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS briefing_feedback (
  id UUID PRIMARY KEY,
  user_key TEXT NOT NULL,
  item_id TEXT NOT NULL,
  signal TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
