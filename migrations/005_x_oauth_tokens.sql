CREATE TABLE IF NOT EXISTS x_oauth_tokens (
  id UUID PRIMARY KEY,
  user_key TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'x',
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT,
  token_type TEXT,
  scope TEXT,
  expires_at TIMESTAMPTZ,
  refresh_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_x_oauth_tokens_user_provider UNIQUE (user_key, provider)
);

CREATE INDEX IF NOT EXISTS idx_x_oauth_tokens_user_key
  ON x_oauth_tokens (user_key);
