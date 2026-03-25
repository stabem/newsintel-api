import { createHash } from 'node:crypto';
import { config } from '../config';
import { getRedis } from './cache';
import type { NewsItem } from '../types/news';
import { finalPassPtBrTextCleanup } from './textNormalization';
import { logger } from './logger';

// ── Enrichment limits ───────────────────────────────────────────────
/** Max bytes of HTML to read when scraping og:image tags. */
const OG_HTML_MAX_CHARS = 200_000;
/** Minimum timeout (ms) for enrichment HTTP fetches. */
const ENRICHMENT_MIN_TIMEOUT_MS = 200;

type Enrichment = { imageUrl: string | null; ogTitle: string | null };

function unwrapKnownRedirectUrl(raw: string): string {
  const trimmed = raw.trim();

  // Folha RSS redirect wrapper: https://redir.folha.com.br/.../*https://target
  const starIdx = trimmed.indexOf('*http');
  if (starIdx >= 0) {
    const candidate = trimmed.slice(starIdx + 1);
    if (candidate.startsWith('http://') || candidate.startsWith('https://')) return candidate;
  }

  try {
    const u = new URL(trimmed);
    for (const key of ['url', 'u', 'target', 'redirect', 'dest', 'destination']) {
      const candidate = u.searchParams.get(key);
      if (candidate && (candidate.startsWith('http://') || candidate.startsWith('https://'))) {
        return candidate;
      }
    }
  } catch (err) {
    logger.warn({ err, component: 'imageEnrichment' }, 'unwrapKnownRedirectUrl URL parse failed');
  }

  return trimmed;
}

const memoryCache = new Map<string, { expiresAt: number; value: Enrichment }>();

function cacheKey(url: string): string {
  return `news:enrich:v2:${createHash('sha1').update(url).digest('hex')}`;
}

function isPublicHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;

    const host = u.hostname.toLowerCase();
    if (!host) return false;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') return false;
    if (host.endsWith('.localhost') || host.endsWith('.local')) return false;

    if (/^(10\.|127\.|169\.254\.|192\.168\.|0\.)/.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return false;
    if (/^100\.(6[4-9]|[7-9]\d|1\d\d|12[0-7])\./.test(host)) return false;
    if (/^fc00:|^fd00:|^fe80:|^::1$/i.test(host)) return false;

    return true;
  } catch {
    return false;
  }
}

function normalizeImageCandidate(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!raw) return null;

  const candidate = raw.startsWith('//') ? `https:${raw}` : raw;
  if (!isPublicHttpUrl(candidate)) return null;

  try {
    return new URL(candidate).toString();
  } catch {
    return null;
  }
}

function getMetaContent(html: string, matcher: RegExp): string | null {
  const m = html.match(matcher);
  return m?.[1]?.trim() || null;
}

function extractOpenGraph(html: string): Enrichment {
  const ogImage =
    getMetaContent(html, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
    getMetaContent(html, /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["'][^>]*>/i);

  const ogTitle =
    getMetaContent(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["'][^>]*>/i) ||
    getMetaContent(html, /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["'][^>]*>/i);

  return {
    imageUrl: normalizeImageCandidate(ogImage),
    ogTitle: ogTitle ? finalPassPtBrTextCleanup(ogTitle) : null,
  };
}

async function readRedis(key: string): Promise<Enrichment | null> {
  if (!config.redisUrl || process.env.NODE_ENV === 'test' || Boolean(process.env.TAP)) return null;
  try {
    const redis = getRedis();
    await redis.connect();
    const raw = await redis.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Enrichment;
    return {
      imageUrl: normalizeImageCandidate(parsed.imageUrl),
      ogTitle: parsed.ogTitle || null,
    };
  } catch (err) {
    logger.warn({ err, component: 'imageEnrichment' }, 'readRedis cache read failed');
    return null;
  }
}

async function writeRedis(key: string, value: Enrichment): Promise<void> {
  if (!config.redisUrl || process.env.NODE_ENV === 'test' || Boolean(process.env.TAP)) return;
  if (!value.imageUrl && !value.ogTitle) return;
  try {
    const redis = getRedis();
    await redis.connect();
    await redis.set(key, JSON.stringify(value), 'EX', config.imageEnrichmentCacheTtlSec);
  } catch (err) {
    logger.warn({ err, component: 'imageEnrichment' }, 'writeRedis cache write failed');
  }
}

async function enrichFromUrl(url: string): Promise<Enrichment> {
  const timeoutMs = Math.max(ENRICHMENT_MIN_TIMEOUT_MS, config.imageEnrichmentTimeoutMs);
  const resolvedUrl = unwrapKnownRedirectUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(resolvedUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': 'newsintel-api/1.0 (+image-enrichment)',
        accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!res.ok || res.status >= 300) return { imageUrl: null, ogTitle: null };

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return { imageUrl: null, ogTitle: null };

    const html = (await res.text()).slice(0, OG_HTML_MAX_CHARS);
    return extractOpenGraph(html);
  } catch (err) {
    logger.warn({ err, component: 'imageEnrichment' }, 'enrichFromUrl fetch failed');
    return { imageUrl: null, ogTitle: null };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveEnrichment(url: string): Promise<Enrichment> {
  const key = cacheKey(url);
  const now = Date.now();
  const memo = memoryCache.get(key);
  if (memo && memo.expiresAt > now) return memo.value;

  const redisHit = await readRedis(key);
  if (redisHit && (redisHit.imageUrl || redisHit.ogTitle)) {
    memoryCache.set(key, {
      expiresAt: now + config.imageEnrichmentCacheTtlSec * 1000,
      value: redisHit,
    });
    return redisHit;
  }

  const value = await enrichFromUrl(url);
  if (value.imageUrl || value.ogTitle) {
    memoryCache.set(key, {
      expiresAt: now + config.imageEnrichmentCacheTtlSec * 1000,
      value,
    });
    await writeRedis(key, value);
  }
  return value;
}

export async function enrichNewsItemsImageUrls(items: NewsItem[]): Promise<NewsItem[]> {
  if (config.disableRemoteFetch) return items;

  const cap = Math.max(0, config.imageEnrichmentMaxItemsPerResponse);
  if (cap === 0) return items;

  const out = [...items];
  let used = 0;

  for (let i = 0; i < out.length; i++) {
    if (used >= cap) break;

    const item = out[i];
    if (item.image_url) continue;
    if (!isPublicHttpUrl(item.url)) continue;

    const enrichment = await resolveEnrichment(item.url);
    used += 1;

    const maybeTitle = enrichment.ogTitle && item.title.includes('�') ? enrichment.ogTitle : item.title;
    out[i] = {
      ...item,
      title: finalPassPtBrTextCleanup(maybeTitle),
      image_url: enrichment.imageUrl,
      thumbnail_url: enrichment.imageUrl,
    };
  }

  return out;
}
