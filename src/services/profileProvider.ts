import { randomUUID } from 'node:crypto';
import Parser from 'rss-parser';
import { config } from '../config';
import { getDbPool } from '../lib/db';
import { logger } from '../lib/logger';
import type { NormalizedProfile, TopicSignal } from '../types/profile';
import { XApiGraphAdapter, type XFollowUser, type XGraphAdapter } from './xGraphAdapter';

function defaultProfile(userKey: string): NormalizedProfile {
  const profile: NormalizedProfile = {
    user_key: userKey,
    country_code: 'BR',
    languages: ['pt', 'en'],
    topics: [
      { label: 'ai', confidence: 0.9 },
      { label: 'macro', confidence: 0.8 },
      { label: 'crypto', confidence: 0.75 },
    ],
    bias_spectrum: { left: 0.3, center: 0.4, right: 0.3 },
    profile_provider: 'manual',
    following_count: null,
    last_synced_at: null,
  };
  return withNormalizedView(profile);
}

function withNormalizedView(profile: NormalizedProfile): NormalizedProfile {
  return {
    ...profile,
    normalized: {
      country: profile.country_code,
      topics: profile.topics,
      languages: profile.languages,
      biasSpectrum: profile.bias_spectrum,
    },
  };
}

function buildExplicitTopics(topics?: string[]): TopicSignal[] {
  const normalized = Array.from(
    new Set(
      (topics || [])
        .map((t) =>
          String(t || '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    ),
  ).slice(0, 12);

  return normalized.map((label, idx) => ({
    label,
    confidence: Number(Math.max(0.55, 0.9 - idx * 0.03).toFixed(3)),
  }));
}

function mergeTopicSignals(primary: TopicSignal[], explicit?: string[]): TopicSignal[] {
  const explicitSignals = buildExplicitTopics(explicit);
  if (!explicitSignals.length) return primary;
  const map = new Map<string, TopicSignal>();
  for (const t of primary) map.set(t.label.toLowerCase(), t);
  for (const t of explicitSignals) map.set(t.label.toLowerCase(), t);
  return Array.from(map.values()).slice(0, 12);
}

function inferTopicsFromText(raw: string): TopicSignal[] {
  const lowered = raw.toLowerCase();
  const pairs: Array<[string, string[]]> = [
    [
      'ai',
      [
        'ai',
        'llm',
        'machine learning',
        'openai',
        'anthropic',
        'gpt',
        'deep learning',
        'neural',
        'chatbot',
        'generative',
      ],
    ],
    ['crypto', ['crypto', 'bitcoin', 'ethereum', 'bybit', 'blockchain', 'defi', 'web3', 'nft', 'solana', 'binance']],
    ['macro', ['macro', 'fed', 'juros', 'inflation', 'fomc', 'gdp', 'pib', 'selic', 'treasury', 'monetary']],
    [
      'dev',
      [
        'dev',
        'software',
        'api',
        'backend',
        'javascript',
        'typescript',
        'python',
        'rust',
        'github',
        'open source',
        'frontend',
        'devops',
      ],
    ],
    [
      'markets',
      ['stocks', 'nasdaq', 'sp500', 'equities', 'futures', 'trading', 'hedge', 'portfolio', 'dow jones', 'ibovespa'],
    ],
    [
      'sports',
      [
        'football',
        'soccer',
        'nba',
        'sports',
        'futebol',
        'f1',
        'formula 1',
        'champions league',
        'premier league',
        'copa',
      ],
    ],
    [
      'politics',
      ['politics', 'eleições', 'election', 'congress', 'senate', 'governo', 'trump', 'lula', 'democracy', 'diplomacy'],
    ],
    [
      'health',
      ['health', 'saúde', 'medicine', 'vaccine', 'hospital', 'mental health', 'wellness', 'nutrition', 'fitness'],
    ],
    ['science', ['science', 'ciência', 'nasa', 'physics', 'biology', 'research', 'climate', 'environment', 'space']],
    ['business', ['startup', 'entrepreneur', 'venture', 'vc', 'fundraising', 'ceo', 'founder', 'scale', 'saas', 'b2b']],
    [
      'culture',
      ['music', 'cinema', 'film', 'arte', 'design', 'fashion', 'photography', 'literatura', 'book', 'podcast'],
    ],
    ['education', ['education', 'educação', 'university', 'learning', 'teacher', 'student', 'course', 'academia']],
  ];

  const out: TopicSignal[] = [];
  for (const [label, keys] of pairs) {
    const hits = keys.filter((k) => lowered.includes(k)).length;
    if (hits > 0) {
      out.push({ label, confidence: Math.min(0.95, 0.45 + hits * 0.18) });
    }
  }

  if (out.length === 0) return [{ label: 'world', confidence: 0.5 }];
  return out.sort((a, b) => b.confidence - a.confidence).slice(0, 8);
}

function inferCountryFromText(raw: string): string {
  const txt = raw.toLowerCase();

  // Score each country by keyword hits instead of first-match
  const countryScores: Array<[string, string[]]> = [
    ['BR', ['brasil', 'brazil', 'são paulo', 'rio de janeiro', 'brasileiro', 'brasileira', 'folha', 'globo']],
    ['US', ['usa', 'united states', 'new york', 'silicon valley', 'washington', 'american', 'california']],
    ['AR', ['argentina', 'buenos aires', 'argentino']],
    ['GB', ['uk', 'london', 'united kingdom', 'british', 'england']],
    ['DE', ['germany', 'deutschland', 'berlin', 'münchen']],
    ['FR', ['france', 'paris', 'français']],
    ['JP', ['japan', 'tokyo', '日本']],
    ['IN', ['india', 'mumbai', 'delhi', 'bangalore']],
  ];

  let bestCountry = '';
  let bestScore = 0;
  for (const [code, keywords] of countryScores) {
    const hits = keywords.filter((k) => txt.includes(k)).length;
    if (hits > bestScore) {
      bestScore = hits;
      bestCountry = code;
    }
  }

  return bestCountry || '';
}

function inferLanguagesFromText(raw: string): string[] {
  const txt = raw.toLowerCase();
  const langs = new Set<string>();
  if (/[áàâãéêíóôõúç]/.test(txt) || txt.includes(' brasil ') || txt.includes('futebol')) langs.add('pt');
  if (txt.includes(' the ') || txt.includes(' and ') || txt.includes('market')) langs.add('en');
  if (txt.includes(' hola ') || txt.includes(' argentina ') || txt.includes('fútbol')) langs.add('es');
  if (langs.size === 0) {
    langs.add('pt');
    langs.add('en');
  }
  return Array.from(langs).slice(0, 4);
}

function inferBiasFromText(raw: string) {
  const txt = raw.toLowerCase();
  let left = 0;
  let center = 0;
  let right = 0;

  for (const k of ['social', 'worker', 'equality', 'climate', 'public health']) if (txt.includes(k)) left += 1;
  for (const k of ['market', 'crypto', 'business', 'freedom', 'tax']) if (txt.includes(k)) right += 1;
  for (const k of ['analysis', 'data', 'facts', 'research']) if (txt.includes(k)) center += 1;

  const total = left + center + right;
  if (total === 0) return { left: 0.3, center: 0.4, right: 0.3 };
  const norm = {
    left: Number((left / total).toFixed(3)),
    center: Number((center / total).toFixed(3)),
    right: Number((right / total).toFixed(3)),
  };

  const drift = Number((1 - (norm.left + norm.center + norm.right)).toFixed(3));
  if (drift !== 0) norm.center = Number((norm.center + drift).toFixed(3));
  return norm;
}

const rssParser = new Parser();

async function fetchTimelineTextFromNitter(xUsername: string): Promise<string> {
  if (!xUsername || config.disableRemoteFetch) return '';

  for (const base of config.nitterBaseUrls) {
    try {
      const feedUrl = `${base.replace(/\/$/, '')}/${xUsername}/rss`;
      const feed = await rssParser.parseURL(feedUrl);
      const text = (feed.items || [])
        .slice(0, 30)
        .map((it) => `${it.title || ''} ${it.contentSnippet || ''}`.trim())
        .join(' ')
        .trim();
      if (text.length > 20) return text;
    } catch (err) {
      logger.warn({ err, component: 'profileProvider', base }, 'fetchTimelineTextFromNitter failed');
    }
  }
  return '';
}

async function upsertProfile(profile: NormalizedProfile): Promise<void> {
  try {
    const db = getDbPool();
    await db.query(
      `
      INSERT INTO user_profiles (
        id, user_key, x_user_id, x_username, country_code, languages,
        topics, bias_spectrum, profile_provider, following_count, last_synced_at, sync_version, updated_at
      ) VALUES (
        gen_random_uuid(), $1, $2, $3, $4, $5,
        $6::jsonb, $7::jsonb, $8, $9, $10, 1, now()
      )
      ON CONFLICT (user_key) DO UPDATE SET
        x_user_id = EXCLUDED.x_user_id,
        x_username = EXCLUDED.x_username,
        country_code = EXCLUDED.country_code,
        languages = EXCLUDED.languages,
        topics = EXCLUDED.topics,
        bias_spectrum = EXCLUDED.bias_spectrum,
        profile_provider = EXCLUDED.profile_provider,
        following_count = EXCLUDED.following_count,
        last_synced_at = EXCLUDED.last_synced_at,
        sync_version = user_profiles.sync_version + 1,
        updated_at = now()
    `,
      [
        profile.user_key,
        profile.x_user_id || null,
        profile.x_username || null,
        profile.country_code,
        profile.languages,
        JSON.stringify(profile.topics),
        JSON.stringify(profile.bias_spectrum),
        profile.profile_provider,
        profile.following_count || null,
        profile.last_synced_at || null,
      ],
    );
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'upsertProfile database write failed');
  }
}

/**
 * Link X identity (user_id + username) to an existing profile.
 * Called by OAuth callback to ensure the bearer-derived user_key
 * has the X identity needed for x-api sync.
 */
export async function linkXIdentityToProfile(userKey: string, xUserId: string, xUsername?: string): Promise<void> {
  try {
    const db = getDbPool();
    await db.query(
      `UPDATE user_profiles
       SET x_user_id = $2, x_username = COALESCE($3, x_username), updated_at = now()
       WHERE user_key = $1 AND (x_user_id IS NULL OR x_user_id = '')`,
      [userKey, xUserId, xUsername || null],
    );
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'linkXIdentityToProfile failed');
  }
}

async function insertSignals(userKey: string, provider: string, profile: NormalizedProfile): Promise<void> {
  try {
    const db = getDbPool();
    for (const t of profile.topics) {
      await db.query(
        `
        INSERT INTO user_profile_signals (id, user_key, provider, signal_type, signal_key, signal_value)
        VALUES ($1,$2,$3,'topic',$4,$5::jsonb)
      `,
        [randomUUID(), userKey, provider, t.label, JSON.stringify(t)],
      );
    }
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'insertSignals database write failed');
  }
}

async function getBaselineFollowIds(userKey: string): Promise<string[]> {
  try {
    const db = getDbPool();
    const res = await db.query(`SELECT follow_ids FROM x_social_graph_sync_baseline WHERE user_key=$1 LIMIT 1`, [
      userKey,
    ]);
    if (res.rows[0]?.follow_ids) return res.rows[0].follow_ids as string[];
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'getBaselineFollowIds database read failed');
  }
  return [];
}

async function persistSocialGraphSyncRun(input: {
  userKey: string;
  status: 'running' | 'completed' | 'failed';
  startedAt: string;
  completedAt?: string | null;
  follows: XFollowUser[];
  counts: Record<string, number>;
  diff: Record<string, number>;
  errorMessage?: string;
}) {
  try {
    const db = getDbPool();
    await db.query(
      `
      INSERT INTO x_social_graph_sync_runs (
        id, user_key, status, started_at, completed_at, counts, diff_counts, snapshot, error_message, created_at, updated_at
      ) VALUES (
        gen_random_uuid(), $1, $2, $3::timestamptz, $4::timestamptz, $5::jsonb, $6::jsonb, $7::jsonb, $8, now(), now()
      )
    `,
      [
        input.userKey,
        input.status,
        input.startedAt,
        input.completedAt || null,
        JSON.stringify(input.counts),
        JSON.stringify(input.diff),
        JSON.stringify({ follows: input.follows }),
        input.errorMessage || null,
      ],
    );

    if (input.status === 'completed') {
      const followIds = input.follows.map((f) => f.id);
      await db.query(
        `
        INSERT INTO x_social_graph_sync_baseline (user_key, follow_ids, updated_at)
        VALUES ($1, $2::text[], now())
        ON CONFLICT (user_key) DO UPDATE SET
          follow_ids = EXCLUDED.follow_ids,
          updated_at = now()
      `,
        [input.userKey, followIds],
      );
    }
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'persistSocialGraphSyncRun database write failed');
  }
}

async function ingestXFollowingGraph(
  userKey: string,
  adapter: XGraphAdapter,
  pagination?: { pageSize?: number; maxPages?: number; maxUsers?: number },
): Promise<{ follows: XFollowUser[]; counts: Record<string, number>; diff: Record<string, number> }> {
  const pageSize = pagination?.pageSize ?? config.xFollowingPageSize;
  const maxPages = pagination?.maxPages ?? config.xFollowingMaxPages;
  const maxUsers = pagination?.maxUsers ?? config.xFollowingMaxUsers;

  const follows: XFollowUser[] = [];
  let cursor: string | undefined;
  let pages = 0;

  while (pages < maxPages && follows.length < maxUsers) {
    const remaining = maxUsers - follows.length;
    const pageLimit = Math.min(pageSize, remaining);
    const page = await adapter.listFollowing(userKey, { cursor, limit: pageLimit });
    follows.push(...page.users.slice(0, remaining));
    pages += 1;
    cursor = page.nextCursor || undefined;
    if (!cursor || page.users.length === 0) break;
  }

  const unique = Array.from(new Map(follows.map((u) => [u.id, u])).values());
  const baseline = await getBaselineFollowIds(userKey);
  const currentIds = new Set(unique.map((u) => u.id));
  const baselineIds = new Set(baseline);

  let added = 0;
  let removed = 0;
  currentIds.forEach((id) => {
    if (!baselineIds.has(id)) added += 1;
  });
  baselineIds.forEach((id) => {
    if (!currentIds.has(id)) removed += 1;
  });

  return {
    follows: unique,
    counts: {
      pages,
      fetched: follows.length,
      unique: unique.length,
    },
    diff: {
      baseline: baseline.length,
      added,
      removed,
      unchanged: Math.max(0, unique.length - added),
    },
  };
}

function normalizeFromFollows(userKey: string, follows: XFollowUser[], explicitTopics?: string[]): NormalizedProfile {
  const text = follows
    .map((f) => `${f.name || ''} ${f.description || ''} ${f.location || ''} ${f.lang || ''}`)
    .join(' ');
  const profile: NormalizedProfile = {
    ...defaultProfile(userKey),
    profile_provider: 'x-api',
    topics: mergeTopicSignals(inferTopicsFromText(text), explicitTopics),
    country_code: inferCountryFromText(text),
    languages: inferLanguagesFromText(text),
    bias_spectrum: inferBiasFromText(text),
    following_count: follows.length,
    last_synced_at: new Date().toISOString(),
  };
  return withNormalizedView(profile);
}

export async function getProfile(userKey: string): Promise<NormalizedProfile> {
  try {
    const db = getDbPool();
    const res = await db.query(
      `SELECT user_key,x_user_id,x_username,country_code,languages,topics,bias_spectrum,profile_provider,following_count,last_synced_at
       FROM user_profiles WHERE user_key=$1 LIMIT 1`,
      [userKey],
    );
    if (res.rowCount && res.rows[0]) {
      type ProfileRow = {
        user_key: string;
        x_user_id?: string | null;
        x_username?: string | null;
        country_code?: string;
        languages?: string[];
        topics?: NormalizedProfile['topics'];
        bias_spectrum?: NormalizedProfile['bias_spectrum'];
        profile_provider?: string;
        following_count?: number | null;
        last_synced_at?: string | null;
      };
      const r = res.rows[0] as ProfileRow;
      return withNormalizedView({
        user_key: r.user_key,
        x_user_id: r.x_user_id,
        x_username: r.x_username,
        country_code: r.country_code || 'BR',
        languages: r.languages || ['pt', 'en'],
        topics: r.topics || [{ label: 'world', confidence: 0.5 }],
        bias_spectrum: r.bias_spectrum || { left: 0.3, center: 0.4, right: 0.3 },
        profile_provider: (r.profile_provider || 'manual') as NormalizedProfile['profile_provider'],
        following_count: r.following_count,
        last_synced_at: r.last_synced_at ? new Date(r.last_synced_at).toISOString() : null,
      });
    }
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'getProfile database read failed, using default profile');
  }
  return defaultProfile(userKey);
}

export async function syncProfile(
  userKey: string,
  opts?: {
    mode?: string;
    x_username?: string;
    free_text?: string;
    topics?: string[];
    xGraphAdapter?: XGraphAdapter;
    pagination?: { pageSize?: number; maxPages?: number; maxUsers?: number };
  },
) {
  const mode = (opts?.mode || 'manual').toLowerCase();

  let profile = defaultProfile(userKey);

  if (mode === 'x-browser') {
    let text = opts?.free_text || '';
    if (!text && opts?.x_username) {
      text = await fetchTimelineTextFromNitter(opts.x_username);
    }
    profile = withNormalizedView({
      ...profile,
      x_username: opts?.x_username || null,
      profile_provider: 'x-browser',
      topics: mergeTopicSignals(inferTopicsFromText(text), opts?.topics),
      country_code: inferCountryFromText(text),
      languages: inferLanguagesFromText(text),
      bias_spectrum: inferBiasFromText(text),
      last_synced_at: new Date().toISOString(),
    });
  } else if (mode === 'x-api') {
    const startedAt = new Date().toISOString();
    const adapter = opts?.xGraphAdapter || new XApiGraphAdapter();

    // Resolve x_username from profile if not explicitly provided (needed for x-browser fallback)
    let xUsername = opts?.x_username;
    if (!xUsername) {
      const stored = await getProfile(userKey);
      if (stored.x_username) xUsername = stored.x_username;
    }

    try {
      const ingestion = await ingestXFollowingGraph(userKey, adapter, opts?.pagination);
      profile = normalizeFromFollows(userKey, ingestion.follows, opts?.topics);

      await persistSocialGraphSyncRun({
        userKey,
        status: 'completed',
        startedAt,
        completedAt: new Date().toISOString(),
        follows: ingestion.follows,
        counts: ingestion.counts,
        diff: ingestion.diff,
      });
    } catch (err) {
      const usingDefaultAdapter = !opts?.xGraphAdapter;
      const apiError = err instanceof Error ? err.message : String(err);

      // Custom adapters should remain strict for tests/callers that expect propagation.
      if (!usingDefaultAdapter) {
        await persistSocialGraphSyncRun({
          userKey,
          status: 'failed',
          startedAt,
          completedAt: new Date().toISOString(),
          follows: [],
          counts: { pages: 0, fetched: 0, unique: 0 },
          diff: { baseline: 0, added: 0, removed: 0, unchanged: 0 },
          errorMessage: apiError,
        });
        throw err;
      }

      let text = opts?.free_text || '';
      if (!text && xUsername) {
        text = await fetchTimelineTextFromNitter(xUsername);
      }

      profile = withNormalizedView({
        ...profile,
        x_username: xUsername || null,
        profile_provider: 'x-browser',
        topics: mergeTopicSignals(inferTopicsFromText(text), opts?.topics),
        country_code: inferCountryFromText(text),
        languages: inferLanguagesFromText(text),
        bias_spectrum: inferBiasFromText(text),
        last_synced_at: new Date().toISOString(),
      });

      await persistSocialGraphSyncRun({
        userKey,
        status: 'completed',
        startedAt,
        completedAt: new Date().toISOString(),
        follows: [],
        counts: { pages: 0, fetched: 0, unique: 0 },
        diff: { baseline: 0, added: 0, removed: 0, unchanged: 0 },
        errorMessage: `api:${apiError};fallback:x-browser`,
      });
    }
  } else if (mode === 'manual') {
    const text = opts?.free_text || '';
    const explicitTopics = buildExplicitTopics(opts?.topics);
    profile = withNormalizedView({
      ...profile,
      profile_provider: 'manual',
      topics: explicitTopics.length > 0 ? explicitTopics : text ? inferTopicsFromText(text) : profile.topics,
      country_code: text ? inferCountryFromText(text) : profile.country_code,
      languages: text ? inferLanguagesFromText(text) : profile.languages,
      bias_spectrum: text ? inferBiasFromText(text) : profile.bias_spectrum,
      last_synced_at: new Date().toISOString(),
    });
  }

  await upsertProfile(profile);
  await insertSignals(userKey, profile.profile_provider, profile);

  return profile;
}

export async function getLatestFollowingSnapshot(userKey: string): Promise<{ follows: XFollowUser[] }> {
  try {
    const db = getDbPool();
    const res = await db.query(
      `SELECT snapshot
       FROM x_social_graph_sync_runs
       WHERE user_key=$1 AND status='completed'
       ORDER BY completed_at DESC NULLS LAST, created_at DESC
       LIMIT 1`,
      [userKey],
    );

    const snapshot = res.rows?.[0]?.snapshot as { follows?: XFollowUser[] } | undefined;
    const follows = Array.isArray(snapshot?.follows) ? (snapshot?.follows ?? []) : [];
    return { follows };
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'getLatestFollowingSnapshot database read failed');
    return { follows: [] };
  }
}

export async function getFollowingInterestSignals(userKey: string): Promise<{ keywords: string[]; count: number }> {
  try {
    const { follows } = await getLatestFollowingSnapshot(userKey);

    const stop = new Set(['news', 'media', 'official', 'brasil', 'brazil', 'portal', 'oficial']);
    const bag = new Map<string, number>();

    for (const f of follows.slice(0, 250)) {
      const txt = `${f.username || ''} ${f.name || ''} ${f.description || ''}`.toLowerCase();
      const tokens = txt
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 4 && t.length <= 24 && !stop.has(t));

      for (const t of tokens) {
        bag.set(t, (bag.get(t) || 0) + 1);
      }
    }

    const keywords = Array.from(bag.entries())
      .filter(([, c]) => c >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([k]) => k);

    return { keywords, count: follows.length };
  } catch (err) {
    logger.warn({ err, component: 'profileProvider' }, 'getFollowingInterestSignals failed');
    return { keywords: [], count: 0 };
  }
}
