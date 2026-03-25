import { headlineFingerprint } from '../lib/newsUtils';

// ── Cluster key ─────────────────────────────────────────────────────

export function clusterKey(title: string): string {
  const fp = headlineFingerprint(title || '');
  if (!fp) return '';
  const words = fp.split(' ').filter((w) => w.length >= 4).slice(0, 5);
  return words.join(' ');
}

// ── Following-signals boost ─────────────────────────────────────────

export function applyFollowingSignalsBoost<T extends { title: string; summary?: string; relevance_score: number }>(
  items: T[],
  keywords: string[],
): T[] {
  if (!keywords.length) return items;

  return items.map((item) => {
    const text = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
    let hits = 0;
    for (const kw of keywords) {
      if (text.includes(kw)) hits += 1;
    }
    const delta = Math.min(0.45, hits * 0.06);
    return {
      ...item,
      relevance_score: Number((item.relevance_score + delta).toFixed(4)),
    } as T;
  });
}

export function applyTopicOnlyBoost<T extends { title: string; summary?: string; topics?: string[]; relevance_score: number }>(
  items: T[],
  topics: string[],
): T[] {
  if (!topics.length) return items;

  return items.map((item) => {
    const text = `${item.title || ''} ${item.summary || ''} ${(item.topics || []).join(' ')}`.toLowerCase();
    let hits = 0;
    for (const topic of topics) {
      const normalized = String(topic || '').trim().toLowerCase();
      if (!normalized) continue;
      if (text.includes(normalized)) hits += 1;
    }
    const delta = Math.min(0.28, hits * 0.04);
    return {
      ...item,
      relevance_score: Number((item.relevance_score + delta).toFixed(4)),
    } as T;
  });
}

// ── Story bundles ───────────────────────────────────────────────────

export type StoryBundle = {
  story_key: string;
  related_count: number;
  source_count: number;
  related_headlines: string[];
  related_links: Array<{ title: string; source: string; url: string }>;
  event_summary: string;
};

export function buildStoryBundles<T extends { id: string; title: string; source_id: string; source_name?: string; url?: string; published_at?: string }>(items: T[]): Map<string, StoryBundle> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = clusterKey(item.title) || item.id;
    const arr = groups.get(key) || [];
    arr.push(item);
    groups.set(key, arr);
  }

  const index = new Map<string, StoryBundle>();
  for (const [key, arr] of groups.entries()) {
    const sourceCount = new Set(arr.map((a) => a.source_id)).size;
    const related = arr
      .map((a) => a.title)
      .filter(Boolean)
      .slice(0, 5);
    const relatedLinks = arr
      .filter((a) => Boolean(a.url))
      .slice(0, 5)
      .map((a) => ({
        title: String(a.title || '').slice(0, 140),
        source: String(a.source_name || a.source_id || 'source'),
        url: String(a.url || ''),
      }));

    const eventSummary = related.length > 0 ? related.slice(0, 2).join(' • ') : 'Related story cluster';

    for (const item of arr) {
      index.set(item.id, {
        story_key: key,
        related_count: arr.length,
        source_count: sourceCount,
        related_headlines: related,
        related_links: relatedLinks,
        event_summary: eventSummary,
      });
    }
  }

  return index;
}

// ── Story leaders (deduplicate by cluster) ──────────────────────────

export function selectStoryLeaders<T extends { id: string; title: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];

  for (const item of items) {
    const key = clusterKey(item.title) || item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }

  return out;
}

// ── Hybrid source blend ─────────────────────────────────────────────

export function applyHybridSourceBlend<T extends { source_id: string; reliability_score: number; relevance_score: number }>(items: T[]): T[] {
  return items.map((item) => {
    const isX = String(item.source_id || '').startsWith('x:');
    const reliabilityComponent = Math.max(0, Math.min(0.25, (Number(item.reliability_score || 0.7) - 0.6) * 0.4));
    const originBonus = isX ? 0.06 : 0.03;
    const blended = Number((item.relevance_score + reliabilityComponent + originBonus).toFixed(4));

    return {
      ...item,
      relevance_score: blended,
      score_components: {
        reliability_component: Number(reliabilityComponent.toFixed(4)),
        origin_bonus: Number(originBonus.toFixed(4)),
        origin_type: isX ? 'x_following' : 'external_provider',
      },
    } as T;
  });
}

// ── Trending boost ──────────────────────────────────────────────────

export function applyTrendingBoost<T extends { id: string; title: string; source_id: string; relevance_score: number; published_at?: string }>(items: T[]): T[] {
  const now = Date.now();
  const clusters = new Map<string, { count: number; sources: Set<string>; recentCount: number }>();
  for (const item of items) {
    const key = clusterKey(item.title);
    if (!key) continue;
    const row = clusters.get(key) || { count: 0, sources: new Set<string>(), recentCount: 0 };
    row.count += 1;
    row.sources.add(item.source_id);

    const ts = Date.parse(String(item.published_at || ''));
    const ageHours = Number.isNaN(ts) ? 999 : Math.max(0, (now - ts) / (1000 * 60 * 60));
    if (ageHours <= 24) row.recentCount += 1;

    clusters.set(key, row);
  }

  return items.map((item) => {
    const key = clusterKey(item.title);
    const row = key ? clusters.get(key) : null;
    const mentionCount = row?.count || 1;
    const sourceCount = row?.sources.size || 1;
    const recentCount = row?.recentCount || 0;

    const trend = Math.min(0.65, (mentionCount - 1) * 0.07 + (sourceCount - 1) * 0.14 + recentCount * 0.03);
    return {
      ...item,
      relevance_score: Number((item.relevance_score + trend).toFixed(4)),
      trend_score: Number(Math.min(1, trend / 0.65).toFixed(4)),
      related_count: mentionCount,
      source_count: sourceCount,
      recent_mentions: recentCount,
    } as T;
  });
}
