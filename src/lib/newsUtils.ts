import { createHash } from 'node:crypto';
import type { NewsItem } from '../types/news';
import { normalizeBrokenUtf8Text } from './textNormalization';

// ── Recency scoring ─────────────────────────────────────────────────
/** Default half-life for recency decay (hours). Score drops to 0.5 after this period. */
const DEFAULT_RECENCY_HALF_LIFE_HOURS = 24;

// ── Relevance score range ───────────────────────────────────────────
/** Upper bound for relevance_score (used to normalize into 0-1 for focus). */
const RELEVANCE_SCORE_CEILING = 1.8;

// ── Focus score weights (must sum to 1.0) ───────────────────────────
/** How much relevance contributes to the composite focus score. */
const FOCUS_WEIGHT_RELEVANCE = 0.5;
/** How much recency contributes to the composite focus score. */
const FOCUS_WEIGHT_RECENCY = 0.3;
/** How much source reliability contributes to the composite focus score. */
const FOCUS_WEIGHT_RELIABILITY = 0.2;

// ── Hours-since fallback ────────────────────────────────────────────
/** Returned when a date string cannot be parsed (effectively "very old"). */
const HOURS_SINCE_UNPARSEABLE = 9999;

// ── Dedup title-fingerprint thresholds ──────────────────────────────
/** Minimum character length for a normalized title to be dedup-eligible. */
const DEDUP_MIN_TITLE_LENGTH = 24;
/** Minimum word count for a normalized title to be dedup-eligible. */
const DEDUP_MIN_TITLE_WORDS = 4;

// ── Diversity bias labels ───────────────────────────────────────────
/** Bias labels used to compute the diversity score. */
const DIVERSITY_BIAS_LABELS = ['left', 'center', 'right'] as const;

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
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach((k) => u.searchParams.delete(k));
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
  if (Number.isNaN(t)) return HOURS_SINCE_UNPARSEABLE;
  return (Date.now() - t) / (1000 * 60 * 60);
}

export function recencyScore(
  iso: string,
  halfLifeHours = DEFAULT_RECENCY_HALF_LIFE_HOURS,
  referenceIso?: string,
): number {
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
  const normalizedRelevance = normalizeUnitInterval(item.relevance_score / RELEVANCE_SCORE_CEILING);
  const normalizedReliability = normalizeUnitInterval(item.reliability_score);
  const normalizedRecency = recencyScore(item.published_at, DEFAULT_RECENCY_HALF_LIFE_HOURS, item.fetched_at);

  const score =
    FOCUS_WEIGHT_RELEVANCE * normalizedRelevance +
    FOCUS_WEIGHT_RECENCY * normalizedRecency +
    FOCUS_WEIGHT_RELIABILITY * normalizedReliability;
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

export function normalizeTitle(title: string): string {
  return normalizeBrokenUtf8Text(String(title || ''))
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function headlineFingerprint(title: string): string {
  const normalized = normalizeTitle(title);
  if (!normalized) return '';

  return normalized
    .replace(/\b(?:a|an|the|de|da|do|dos|das|e|em|no|na)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafeTitleDedupCandidate(normalizedTitle: string): boolean {
  if (!normalizedTitle) return false;
  const words = normalizedTitle.split(' ').filter(Boolean);
  return normalizedTitle.length >= DEDUP_MIN_TITLE_LENGTH && words.length >= DEDUP_MIN_TITLE_WORDS;
}

export function dedupNewsItems(items: NewsItem[]): NewsItem[] {
  const seenUrls = new Set<string>();
  const seenFingerprints = new Set<string>();
  const result: NewsItem[] = [];

  for (const item of items) {
    const normalizedUrl = normalizeUrl(item.url || '');
    const hasUrl = normalizedUrl.length > 0;
    const fingerprint = headlineFingerprint(item.title || '');
    const canDedupByTitle = isSafeTitleDedupCandidate(fingerprint);

    if (hasUrl && seenUrls.has(normalizedUrl)) continue;
    if (canDedupByTitle && seenFingerprints.has(fingerprint)) continue;

    if (hasUrl) seenUrls.add(normalizedUrl);
    if (canDedupByTitle) seenFingerprints.add(fingerprint);
    result.push(item);
  }

  return result;
}

export function stableSortByRelevance(items: NewsItem[]): NewsItem[] {
  return [...items].sort((a, b) => {
    if (b.relevance_score !== a.relevance_score) return b.relevance_score - a.relevance_score;

    const ap = Date.parse(a.published_at);
    const bp = Date.parse(b.published_at);
    if (bp !== ap) return bp - ap;

    return a.id.localeCompare(b.id);
  });
}

export function diversityScore(items: NewsItem[]): number {
  if (items.length === 0) return 0;
  const present = new Set(items.map((i) => i.bias_label));
  const count = DIVERSITY_BIAS_LABELS.filter((b) => present.has(b)).length;
  return Number((count / DIVERSITY_BIAS_LABELS.length).toFixed(2));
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
      const hit = i.topics.some((t) => opts.topics?.includes(t));
      if (!hit) return false;
    }
    return true;
  });
}
