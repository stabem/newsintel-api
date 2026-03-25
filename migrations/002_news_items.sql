CREATE TABLE IF NOT EXISTS news_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_name TEXT NOT NULL,
  country_code CHAR(2),
  bias_label TEXT NOT NULL DEFAULT 'unknown',
  reliability_score NUMERIC(5,4) NOT NULL DEFAULT 0,
  topics TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  section TEXT NOT NULL DEFAULT 'world',
  published_at TIMESTAMPTZ NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL,
  relevance_score NUMERIC(6,4) NOT NULL DEFAULT 0,
  image_url TEXT,
  language VARCHAR(8),
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_news_items_published_at ON news_items (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_items_source_id ON news_items (source_id);
CREATE INDEX IF NOT EXISTS idx_news_items_country_code ON news_items (country_code);
CREATE INDEX IF NOT EXISTS idx_news_items_bias_label ON news_items (bias_label);
CREATE INDEX IF NOT EXISTS idx_news_items_topics_gin ON news_items USING GIN (topics);
