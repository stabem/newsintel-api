CREATE TABLE IF NOT EXISTS dynamic_api_keys (
  id UUID PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_key TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  key_salt TEXT NOT NULL,
  name TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT dynamic_api_keys_status_check CHECK (status IN ('active', 'revoked')),
  CONSTRAINT dynamic_api_keys_workspace_prefix_unique UNIQUE (workspace_id, key_prefix)
);

CREATE INDEX IF NOT EXISTS idx_dynamic_api_keys_workspace_user
  ON dynamic_api_keys (workspace_id, user_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dynamic_api_keys_workspace_status
  ON dynamic_api_keys (workspace_id, status, created_at DESC);
