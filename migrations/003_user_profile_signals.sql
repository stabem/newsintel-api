CREATE TABLE IF NOT EXISTS user_profile_signals (
  id UUID PRIMARY KEY,
  user_key TEXT NOT NULL,
  provider TEXT NOT NULL,
  signal_type TEXT NOT NULL,
  signal_key TEXT NOT NULL,
  signal_value JSONB NOT NULL DEFAULT '{}'::jsonb,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_profile_signals_user_key ON user_profile_signals (user_key);
CREATE INDEX IF NOT EXISTS idx_user_profile_signals_signal_type ON user_profile_signals (signal_type);
