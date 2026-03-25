import { config } from '../config';
import { logger } from '../lib/logger';
import { itemIdFromUrl } from '../lib/newsUtils';
import { getXOAuthTokensWithRefresh as getXOAuthTokens } from '../lib/xOAuthTokens';
import type { NewsItem } from '../types/news';
import { getLatestFollowingSnapshot } from './profileProvider';

type FollowLite = { id: string; username?: string; name?: string; description?: string; lang?: string };

type XTweetMetrics = { like_count?: number; retweet_count?: number; quote_count?: number; reply_count?: number };
type XTweet = { id?: string; text?: string; created_at?: string; lang?: string; public_metrics?: XTweetMetrics };
type XTweetsResponse = { data?: XTweet[] };

export function inferTopics(text: string): string[] {
  const t = text.toLowerCase();
  const topics: string[] = [];
  if (/ai|llm|openai|anthropic|machine learning/.test(t)) topics.push('ai');
  if (/bitcoin|ethereum|crypto|blockchain/.test(t)) topics.push('crypto');
  if (/market|econom|inflation|fed|juros/.test(t)) topics.push('macro');
  if (/election|government|policy|congress|senate|governo/.test(t)) topics.push('politics');
  if (/football|soccer|nba|futebol|sports/.test(t)) topics.push('sports');
  return topics.length ? topics : ['world'];
}

export function scoreFromMetrics(
  metrics: { like_count?: number; retweet_count?: number; quote_count?: number; reply_count?: number } | undefined,
): number {
  const likes = Number(metrics?.like_count || 0);
  const reposts = Number(metrics?.retweet_count || 0) + Number(metrics?.quote_count || 0);
  const replies = Number(metrics?.reply_count || 0);
  const raw = likes * 0.004 + reposts * 0.01 + replies * 0.005;
  return Math.max(0.45, Math.min(1.5, 0.55 + raw));
}

async function fetchLatestTweetForFollow(token: string, follow: FollowLite): Promise<NewsItem | null> {
  if (!follow.id) return null;

  const qs = new URLSearchParams();
  qs.set('max_results', '5');
  qs.set('exclude', 'replies,retweets');
  qs.set('tweet.fields', 'created_at,lang,public_metrics');

  const res = await fetch(`https://api.x.com/2/users/${encodeURIComponent(follow.id)}/tweets?${qs.toString()}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'newsintel-api/1.0',
    },
  });

  if (!res.ok) return null;
  const json = (await res.json()) as XTweetsResponse;
  const tweet = Array.isArray(json?.data) ? json.data[0] : null;
  if (!tweet?.id || !tweet?.text) return null;

  const username = follow.username || follow.name || 'x_user';
  const url = `https://x.com/${encodeURIComponent(follow.username || 'i')}/status/${tweet.id}`;
  const text = String(tweet.text || '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    id: itemIdFromUrl(url),
    title: text.slice(0, 140),
    summary: text.slice(0, 400),
    url,
    source_id: `x:${follow.id}`,
    source_name: follow.name || `@${username}`,
    country_code: '',
    bias_label: 'center',
    reliability_score: 0.72,
    topics: inferTopics(`${text} ${follow.description || ''}`),
    section: 'world',
    published_at: tweet.created_at || new Date().toISOString(),
    fetched_at: new Date().toISOString(),
    relevance_score: Number(scoreFromMetrics(tweet.public_metrics).toFixed(4)),
    image_url: null,
    language: String(tweet.lang || follow.lang || 'en').slice(0, 5),
  };
}

export async function fetchXFollowingSignalsAsNews(userKey: string, limit = 8): Promise<NewsItem[]> {
  if (config.disableRemoteFetch) return [];

  const token = await getXOAuthTokens(userKey);
  if (!token?.accessToken) return [];

  const snapshot = await getLatestFollowingSnapshot(userKey);
  const follows = (snapshot.follows || []).filter((f) => Boolean(f.id)).slice(0, Math.max(1, Math.min(20, limit * 2)));
  if (!follows.length) return [];

  const out: NewsItem[] = [];
  for (const follow of follows) {
    if (out.length >= limit) break;
    try {
      const item = await fetchLatestTweetForFollow(token.accessToken, follow);
      if (item) out.push(item);
    } catch (err) {
      logger.warn({ err, component: 'xSignals' }, 'fetchLatestTweetForFollow failed');
    }
  }

  return out;
}
