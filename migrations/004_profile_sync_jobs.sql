CREATE TABLE IF NOT EXISTS profile_sync_jobs (
  id UUID PRIMARY KEY,
  user_key TEXT NOT NULL,
  mode TEXT NOT NULL,
  x_username TEXT,
  status TEXT NOT NULL,
  queue_job_id TEXT,
  error_message TEXT,
  result_profile_provider TEXT,
  result_topics JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profile_sync_jobs_user_key_created_at
  ON profile_sync_jobs (user_key, created_at DESC);
