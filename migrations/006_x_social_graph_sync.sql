CREATE TABLE IF NOT EXISTS x_social_graph_sync_runs (
  id UUID PRIMARY KEY,
  user_key TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  diff_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_x_social_graph_sync_runs_user_key_created_at
  ON x_social_graph_sync_runs (user_key, created_at DESC);

CREATE TABLE IF NOT EXISTS x_social_graph_sync_baseline (
  user_key TEXT PRIMARY KEY,
  follow_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
