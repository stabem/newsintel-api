export type TopicSignal = {
  label: string;
  confidence: number;
};

export type BiasSpectrum = {
  left: number;
  center: number;
  right: number;
};

export type ProfileNormalizedView = {
  country: string;
  topics: TopicSignal[];
  languages: string[];
  biasSpectrum: BiasSpectrum;
};

export type NormalizedProfile = {
  user_key: string;
  x_user_id?: string | null;
  x_username?: string | null;
  country_code: string;
  languages: string[];
  topics: TopicSignal[];
  bias_spectrum: BiasSpectrum;
  normalized?: ProfileNormalizedView;
  profile_provider: 'manual' | 'x-browser' | 'x-api' | 'x-scraper';
  following_count?: number | null;
  last_synced_at?: string | null;
};
