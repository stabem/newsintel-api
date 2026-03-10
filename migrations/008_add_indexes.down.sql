-- Remove performance indexes added in 008_add_indexes.sql
-- Only drop indexes that were newly created in this migration,
-- not ones already created by earlier migrations.

DROP INDEX IF EXISTS idx_news_items_country_published;
DROP INDEX IF EXISTS idx_news_items_language;
DROP INDEX IF EXISTS idx_news_items_fetched_at;
DROP INDEX IF EXISTS idx_dynamic_api_keys_user_key;
DROP INDEX IF EXISTS idx_profile_sync_jobs_user_key_status;
