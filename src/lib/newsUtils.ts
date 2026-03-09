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

export function recencyScore(iso: string, halfLifeHours = 24): number {
  const h = Math.max(0, hoursSince(iso));
  const s = Math.exp(-Math.log(2) * (h / halfLifeHours));
  return Math.max(0, Math.min(1, s));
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
