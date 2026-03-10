export type BiasLabel = 'left' | 'center' | 'right' | 'unknown';
export type BriefingSection = 'breaking' | 'local' | 'world' | 'topic';

export type NewsItem = {
  id: string;
  title: string;
  summary: string;
  url: string;
  source_id: string;
  source_name: string;
  country_code: string;
  bias_label: BiasLabel;
  reliability_score: number;
  topics: string[];
  section: BriefingSection;
  published_at: string;
  fetched_at: string;
  relevance_score: number;
  image_url?: string | null;
  thumbnail_url?: string | null;
  focus_score?: number;
  language?: string;
};

export type BriefingFilters = {
  country?: string;
  topics?: string[];
  bias?: BiasLabel[];
  sinceHours?: number;
  limit: number;
  lang?: string[];
};

export type BriefingEnvelope = {
  success: true;
  schema_version: string;
  status: 'ok' | 'degraded' | 'stale';
  generated_at: string;
  cache_hit: boolean;
  meta: {
    items: number;
    workspace_id?: string;
    filters: {
      country: string | null;
      topics: string | null;
      bias: string | null;
      since_hours: string | null;
      lang: string | null;
    };
    total_sources_queried: number;
    total_articles_considered: number;
    diversity_score: number;
    stale_reason: string | null;
    personalization_applied?: boolean;
    gates?: {
      source_quality: {
        min_reliability_score: number;
        removed_count: number;
      };
      bias_diversity: {
        targets: Array<'left' | 'center' | 'right'>;
        missing_labels: Array<'left' | 'center' | 'right'>;
        strict_mode: boolean;
        passed: boolean;
      };
    };
    note?: string | null;
  };
  sections: {
    breaking: NewsItem[];
    local: NewsItem[];
    world: NewsItem[];
    topics: NewsItem[];
  };
  digest_markdown?: string;
  agent_contract?: {
    name: string;
    version: string;
    ready: boolean;
    workspace_id?: string;
  };
};
