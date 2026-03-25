-- Performance indexes for common query patterns

CREATE INDEX IF NOT EXISTS idx_news_items_country_published
  ON news_items (country_code, published_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_news_items_language
  ON news_items (language);

CREATE INDEX IF NOT EXISTS idx_news_items_fetched_at
  ON news_items (fetched_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_dynamic_api_keys_workspace_status
  ON dynamic_api_keys (workspace_id, status);

CREATE INDEX IF NOT EXISTS idx_dynamic_api_keys_user_key
  ON dynamic_api_keys (user_key);

CREATE INDEX IF NOT EXISTS idx_x_oauth_tokens_user_key
  ON x_oauth_tokens (user_key);

CREATE INDEX IF NOT EXISTS idx_profile_sync_jobs_user_key_status
  ON profile_sync_jobs (user_key, status);

CREATE INDEX IF NOT EXISTS idx_user_profile_signals_user_key
  ON user_profile_signals (user_key);
