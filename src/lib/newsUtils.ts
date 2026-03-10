import { createHash } from 'node:crypto';
import { NewsItem } from '../types/news';

export function splitCsv(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    // strip known tracking params
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach((k) =>
      u.searchParams.delete(k),
    );
    u.hash = '';
    return u.toString();
  } catch {
    return url.trim();
  }
}

export function itemIdFromUrl(url: string): string {
  const normalized = normalizeUrl(url);
  return createHash('sha1').update(normalized).digest('hex');
}

export function hoursSince(iso: string): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 9999;
  return (Date.now() - t) / (1000 * 60 * 60);
}

export function recencyScore(iso: string, halfLifeHours = 24, referenceIso?: string): number {
  const publishedAt = Date.parse(iso);
  if (Number.isNaN(publishedAt)) return 0;

  const referenceAt = referenceIso ? Date.parse(referenceIso) : Date.now();
  const effectiveReference = Number.isNaN(referenceAt) ? Date.now() : referenceAt;

  const ageHours = Math.max(0, (effectiveReference - publishedAt) / (1000 * 60 * 60));
  const s = Math.exp(-Math.log(2) * (ageHours / halfLifeHours));
  return Math.max(0, Math.min(1, s));
}

export function normalizeUnitInterval(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function computeFocusScore(
  item: Pick<NewsItem, 'relevance_score' | 'reliability_score' | 'published_at' | 'fetched_at'>,
): number {
  const normalizedRelevance = normalizeUnitInterval(item.relevance_score / 1.8);
  const normalizedReliability = normalizeUnitInterval(item.reliability_score);
  const normalizedRecency = recencyScore(item.published_at, 24, item.fetched_at);

  const score = 0.5 * normalizedRelevance + 0.3 * normalizedRecency + 0.2 * normalizedReliability;
  return Number(normalizeUnitInterval(score).toFixed(4));
}

export function withDashboardCardSignals(item: NewsItem): NewsItem {
  const image = item.image_url || null;
  return {
    ...item,
    image_url: image,
    thumbnail_url: image,
    focus_score: computeFocusScore(item),
  };
}

export function dedupByUrl(items: NewsItem[]): NewsItem[] {
  const map = new Map<string, NewsItem>();
  for (const item of items) {
    const key = normalizeUrl(item.url);
    const existing = map.get(key);
    if (!existing || item.relevance_score > existing.relevance_score) {
      map.set(key, item);
    }
  }
  return [...map.values()];
}

export function diversityScore(items: NewsItem[]): number {
  if (items.length === 0) return 0;
  const required = ['left', 'center', 'right'];
  const present = new Set(items.map((i) => i.bias_label));
  const count = required.filter((b) => present.has(b as any)).length;
  return Number((count / required.length).toFixed(2));
}

export function applyBasicFilters(
  items: NewsItem[],
  opts: { country?: string; topics?: string[]; bias?: string[]; sinceHours?: number; lang?: string[] },
): NewsItem[] {
  return items.filter((i) => {
    if (opts.country && i.country_code && i.country_code !== opts.country.toUpperCase()) {
      // keep world sources too; country filter is soft for broader relevance
    }

    if (opts.bias && opts.bias.length > 0 && !opts.bias.includes(i.bias_label)) return false;
    if (opts.lang && opts.lang.length > 0 && i.language && !opts.lang.includes(i.language)) return false;
    if (opts.sinceHours && Number.isFinite(opts.sinceHours)) {
      if (hoursSince(i.published_at) > opts.sinceHours) return false;
    }
    if (opts.topics && opts.topics.length > 0) {
      const hit = i.topics.some((t) => opts.topics!.includes(t));
      if (!hit) return false;
    }
    return true;
  });
}
