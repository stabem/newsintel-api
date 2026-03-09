import { randomUUID } from 'node:crypto';
import Parser from 'rss-parser';
import { config } from '../config';
import { getDbPool } from '../lib/db';
import { splitCsv } from '../lib/newsUtils';
import { NormalizedProfile } from '../types/profile';

function defaultProfile(userKey: string): NormalizedProfile {
  return {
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
}

function inferTopicsFromText(raw: string): { label: string; confidence: number }[] {
  const lowered = raw.toLowerCase();
  const pairs: Array<[string, string[]]> = [
    ['ai', ['ai', 'llm', 'machine learning', 'openai', 'anthropic']],
    ['crypto', ['crypto', 'bitcoin', 'ethereum', 'bybit', 'blockchain']],
    ['macro', ['macro', 'fed', 'juros', 'inflation', 'inflation', 'fomc']],
    ['dev', ['dev', 'software', 'api', 'backend', 'javascript', 'typescript']],
    ['markets', ['stocks', 'nasdaq', 'sp500', 'equities', 'futures']],
    ['sports', ['football', 'soccer', 'nba', 'sports', 'futebol']],
  ];

  const out: { label: string; confidence: number }[] = [];
  for (const [label, keys] of pairs) {
    const hits = keys.filter((k) => lowered.includes(k)).length;
    if (hits > 0) {
      out.push({ label, confidence: Math.min(0.95, 0.45 + hits * 0.18) });
    }
  }

  if (out.length === 0) return [{ label: 'world', confidence: 0.5 }];
  return out.sort((a, b) => b.confidence - a.confidence).slice(0, 6);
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
    } catch {
      // try next mirror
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
  } catch {
    // best-effort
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
  } catch {
    // best-effort
  }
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
      const r = res.rows[0] as any;
      return {
        user_key: r.user_key,
        x_user_id: r.x_user_id,
        x_username: r.x_username,
        country_code: r.country_code || 'BR',
        languages: r.languages || ['pt', 'en'],
        topics: r.topics || [{ label: 'world', confidence: 0.5 }],
        bias_spectrum: r.bias_spectrum || { left: 0.3, center: 0.4, right: 0.3 },
        profile_provider: (r.profile_provider || 'manual') as any,
        following_count: r.following_count,
        last_synced_at: r.last_synced_at ? new Date(r.last_synced_at).toISOString() : null,
      };
    }
  } catch {
    // fallback below
  }
  return defaultProfile(userKey);
}

export async function syncProfile(userKey: string, opts?: { mode?: string; x_username?: string; free_text?: string }) {
  const mode = (opts?.mode || 'manual').toLowerCase();

  let profile = defaultProfile(userKey);

  if (mode === 'x-browser') {
    let text = opts?.free_text || '';
    if (!text && opts?.x_username) {
      text = await fetchTimelineTextFromNitter(opts.x_username);
    }
    profile = {
      ...profile,
      x_username: opts?.x_username || null,
      profile_provider: 'x-browser',
      topics: inferTopicsFromText(text),
      last_synced_at: new Date().toISOString(),
    };
  } else if (mode === 'manual') {
    const text = opts?.free_text || '';
    profile = {
      ...profile,
      profile_provider: 'manual',
      topics: text ? inferTopicsFromText(text) : profile.topics,
      last_synced_at: new Date().toISOString(),
    };
  }

  await upsertProfile(profile);
  await insertSignals(userKey, profile.profile_provider, profile);

  return profile;
}

export function parseTopicsFromQuery(raw?: string): string[] {
  return splitCsv(raw);
}
