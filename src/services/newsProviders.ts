import Parser from 'rss-parser';
import { config } from '../config';
import { fetchJsonWithRetry } from '../lib/http';
import { itemIdFromUrl, recencyScore, splitCsv } from '../lib/newsUtils';
import { markProviderResult } from '../lib/providerMetrics';
import { loadSourceRegistry, type SourceEntry } from '../lib/sourceRegistry';
import { normalizeNewsItemText } from '../lib/textNormalization';
import type { NewsItem } from '../types/news';

const rssParser = new Parser();

// ── Item scoring weights (must sum to 1.0) ──────────────────────────
/** Weight of source reliability in the composite relevance score. */
const ITEM_SCORE_WEIGHT_RELIABILITY = 0.6;
/** Weight of recency in the composite relevance score. */
const ITEM_SCORE_WEIGHT_RECENCY = 0.4;
/** Half-life (hours) for the recency component of item scoring. */
const ITEM_SCORE_RECENCY_HALF_LIFE_HOURS = 24;

// ── Default source reliability ──────────────────────────────────────
/** Fallback reliability score when a source has none configured. */
const DEFAULT_RELIABILITY_SCORE = 0.75;

// ── Summary truncation ──────────────────────────────────────────────
/** Max characters kept from a news item summary. */
const SUMMARY_MAX_LENGTH = 400;

// ── RSS retry config ────────────────────────────────────────────────
/** Max number of fetch attempts per RSS source. */
const RSS_MAX_RETRIES = 3;
/** Base delay (ms) between RSS fetch retries (multiplied by attempt number). */
const RSS_RETRY_BASE_DELAY_MS = 250;

// ── RSS encoding detection ──────────────────────────────────────────
/** Number of leading characters to inspect for XML encoding hints. */
const RSS_ENCODING_HEAD_SIZE = 240;

// ── GDELT / Guardian fetch config ───────────────────────────────────
/** Min records to request from GDELT / Guardian regardless of user limit. */
const PROVIDER_MIN_RECORDS = 5;
/** Max records to request from GDELT / Guardian per call. */
const PROVIDER_MAX_RECORDS = 50;
/** HTTP retry count for GDELT / Guardian API calls. */
const PROVIDER_HTTP_RETRIES = 2;
/** HTTP timeout (ms) for GDELT / Guardian API calls. */
const PROVIDER_HTTP_TIMEOUT_MS = 9000;
/** Min items requested from GDELT / Guardian in fetchNewsBatch. */
const BATCH_PROVIDER_MIN_LIMIT = 10;

// ── Per-source RSS limit ────────────────────────────────────────────
/** Minimum items to request per RSS source. */
const PER_SOURCE_MIN_ITEMS = 2;

// ── Mock / fallback ─────────────────────────────────────────────────
/** Minimum items returned by the fallback mock provider. */
const MOCK_MIN_ITEMS = 3;
/** Reliability score assigned to the mock/fallback source. */
const MOCK_RELIABILITY_SCORE = 0.9;

// ── Guardian source reliability ─────────────────────────────────────
/** Reliability score assigned to The Guardian source. */
const GUARDIAN_RELIABILITY_SCORE = 0.85;

function inferSourceMetadata(domainRaw: string): {
  name?: string;
  bias_label?: SourceEntry['bias_label'];
  country_code?: string;
  language?: string;
  reliability_score?: number;
} {
  const d = String(domainRaw || '').toLowerCase();

  if (d.includes('g1.globo.com') || d.endsWith('.globo.com')) {
    return { name: 'G1/Globo', bias_label: 'center', country_code: 'BR', language: 'pt', reliability_score: 0.86 };
  }
  if (d.includes('uol.com.br')) {
    return { name: 'UOL', bias_label: 'center', country_code: 'BR', language: 'pt', reliability_score: 0.8 };
  }
  if (d.includes('folha.uol.com.br')) {
    return { name: 'Folha', bias_label: 'center', country_code: 'BR', language: 'pt', reliability_score: 0.84 };
  }
  if (d.includes('estadao.com.br')) {
    return { name: 'Estadão', bias_label: 'center', country_code: 'BR', language: 'pt', reliability_score: 0.84 };
  }

  return {};
}

function normalizeImageCandidate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw) return null;

  const candidate = raw.startsWith('//') ? `https:${raw}` : raw;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function extractUrlFromValue(value: unknown): string | null {
  const direct = normalizeImageCandidate(value);
  if (direct) return direct;

  if (Array.isArray(value)) {
    for (const entry of value) {
      const url = extractUrlFromValue(entry);
      if (url) return url;
    }
    return null;
  }

  if (!value || typeof value !== 'object') return null;

  const obj = value as Record<string, unknown>;
  const preferredKeys = ['url', 'href', 'link', 'secure_url', 'src'];
  for (const key of preferredKeys) {
    const url = normalizeImageCandidate(obj[key]);
    if (url) return url;
  }

  if (typeof obj.type === 'string' && !obj.type.toLowerCase().startsWith('image')) {
    return null;
  }

  for (const nested of Object.values(obj)) {
    const url = extractUrlFromValue(nested);
    if (url) return url;
  }

  return null;
}

function extractImageFromHtml(content: string): string | null {
  const match = content.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (!match) return null;
  return normalizeImageCandidate(match[1]);
}

export function extractImageUrlFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;

  const data = payload as Record<string, unknown>;
  const knownFields = [
    data.image_url,
    data.imageUrl,
    data.thumbnail_url,
    data.thumbnailUrl,
    data.thumbnail,
    data.image,
    data['media:content'],
    data.media_content,
    data.enclosure,
    data['media:thumbnail'],
    data.media_thumbnail,
    data.socialimage,
    data['og:image'],
    data.og_image,
    data.ogImage,
    data.openGraph,
    data.open_graph,
    data.meta,
  ];

  for (const candidate of knownFields) {
    const url = extractUrlFromValue(candidate);
    if (url) return url;
  }

  const htmlFallback = [data.content, data['content:encoded'], data.summary]
    .filter((v): v is string => typeof v === 'string')
    .map((v) => extractImageFromHtml(v))
    .find((v) => Boolean(v));

  return htmlFallback || null;
}

export function extractImageUrlFromRssItem(item: unknown): string | null {
  return extractImageUrlFromPayload(item);
}

function makeItem(args: {
  title: string;
  summary?: string;
  url: string;
  source: SourceEntry;
  publishedAt?: string;
  topics?: string[];
  imageUrl?: string;
}): NewsItem {
  const rawPublishedAt = args.publishedAt || '';
  const parsed = Date.parse(rawPublishedAt);
  const publishedAt = Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();

  const reliability = Number(args.source.reliability_score || DEFAULT_RELIABILITY_SCORE);
  const score =
    ITEM_SCORE_WEIGHT_RELIABILITY * reliability +
    ITEM_SCORE_WEIGHT_RECENCY * recencyScore(publishedAt, ITEM_SCORE_RECENCY_HALF_LIFE_HOURS);

  return normalizeNewsItemText({
    id: itemIdFromUrl(args.url),
    title: args.title,
    summary: (args.summary || '').slice(0, SUMMARY_MAX_LENGTH),
    url: args.url,
    source_id: args.source.id,
    source_name: args.source.name,
    country_code: args.source.country_code || 'UN',
    bias_label: args.source.bias_label,
    reliability_score: reliability,
    topics: args.topics || args.source.tags || [],
    section: 'world',
    published_at: publishedAt,
    fetched_at: new Date().toISOString(),
    relevance_score: Number(score.toFixed(4)),
    image_url: args.imageUrl,
    language: args.source.language,
  });
}

function replacementCharCount(text: string): number {
  return (text.match(/�/g) || []).length;
}

async function parseRssWithEncodingFallback(url: string) {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'newsintel-api/1.0',
      accept: 'application/rss+xml, application/xml, text/xml;q=0.9,*/*;q=0.8',
    },
  });

  if (!res.ok) throw new Error(`rss_fetch_failed:${res.status}`);

  const bytes = Buffer.from(await res.arrayBuffer());
  const utf8 = bytes.toString('utf8');
  const latin1 = bytes.toString('latin1');

  const head = utf8.slice(0, RSS_ENCODING_HEAD_SIZE).toLowerCase();
  const hintsLatin = /encoding=["'](iso-8859-1|windows-1252|latin1)/i.test(head);

  let chosen = utf8;
  if (hintsLatin || replacementCharCount(latin1) < replacementCharCount(utf8)) {
    chosen = latin1;
  }

  return rssParser.parseString(chosen);
}

async function fetchRssFromSource(source: SourceEntry, perSourceLimit: number): Promise<NewsItem[]> {
  if (!source.rss_url) return [];

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < RSS_MAX_RETRIES; attempt++) {
    try {
      const feed = await parseRssWithEncodingFallback(source.rss_url);
      const items = (feed.items || []).slice(0, perSourceLimit);
      const mapped = items
        .filter((it) => Boolean(it.link) && Boolean(it.title))
        .map((it) =>
          makeItem({
            title: it.title || 'Untitled',
            summary: (it.contentSnippet || it.content || '').replace(/<[^>]+>/g, ' '),
            url: it.link!,
            source,
            publishedAt: it.isoDate || it.pubDate,
            topics: source.tags,
            imageUrl: extractImageUrlFromRssItem(it) || undefined,
          }),
        );
      markProviderResult(`rss:${source.id}`, true);
      return mapped;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, RSS_RETRY_BASE_DELAY_MS * (attempt + 1)));
    }
  }

  markProviderResult(`rss:${source.id}`, false, lastErr);
  return [];
}

async function fetchGdelt(
  country?: string,
  topics?: string[],
  limit = 20 /* overridden by caller */,
): Promise<NewsItem[]> {
  const qParts: string[] = [];
  if (topics && topics.length > 0) {
    qParts.push(`(${topics.map((t) => `"${t}"`).join(' OR ')})`);
  } else {
    qParts.push('(technology OR economy OR geopolitics OR ai OR crypto)');
  }
  if (country) {
    qParts.push(`sourcecountry:${country.toUpperCase()}`);
  }
  const query = qParts.join(' ');
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=ArtList&maxrecords=${Math.max(
    PROVIDER_MIN_RECORDS,
    Math.min(PROVIDER_MAX_RECORDS, limit),
  )}&format=json&sort=datedesc`;

  const json = await fetchJsonWithRetry<any>(url, {
    retries: PROVIDER_HTTP_RETRIES,
    timeoutMs: PROVIDER_HTTP_TIMEOUT_MS,
  });
  if (!json) {
    markProviderResult('gdelt', false, 'fetch_failed');
    return [];
  }

  const rows: any[] = Array.isArray(json?.articles) ? json.articles : [];

  const sourceTemplate: SourceEntry = {
    id: 'gdelt',
    name: 'GDELT',
    homepage_url: 'https://www.gdeltproject.org',
    bias_label: 'unknown',
    reliability_score: DEFAULT_RELIABILITY_SCORE,
    enabled: true,
    tags: topics || [],
    country_code: country?.toUpperCase() || 'UN',
    language: 'en',
  };

  const mapped = rows
    .filter((r) => r?.url && r?.title)
    .map((r) => {
      const domain = typeof r.domain === 'string' ? r.domain : 'gdelt';
      const inferred = inferSourceMetadata(domain);
      const source: SourceEntry = {
        ...sourceTemplate,
        id: `gdelt:${domain}`,
        name: inferred.name || domain,
        bias_label: inferred.bias_label || sourceTemplate.bias_label,
        reliability_score: inferred.reliability_score || sourceTemplate.reliability_score,
        country_code: (inferred.country_code || r.sourcecountry || country || 'UN').toUpperCase(),
        language: inferred.language || r.language || 'en',
      };
      return makeItem({
        title: r.title,
        summary: r.seendate ? `Seen at ${r.seendate}` : 'GDELT article',
        url: r.url,
        source,
        publishedAt: r.seendate,
        topics: topics || [],
        imageUrl: extractImageUrlFromPayload(r) || undefined,
      });
    });

  markProviderResult('gdelt', true);
  return mapped;
}

async function fetchGuardian(topics?: string[], limit = 20): Promise<NewsItem[]> {
  if (!config.guardianApiKey) return [];

  const q = topics && topics.length > 0 ? topics.join(' OR ') : 'world';
  const url = `https://content.guardianapis.com/search?api-key=${encodeURIComponent(
    config.guardianApiKey,
  )}&page-size=${Math.max(PROVIDER_MIN_RECORDS, Math.min(PROVIDER_MAX_RECORDS, limit))}&order-by=newest&show-fields=trailText,thumbnail&q=${encodeURIComponent(
    q,
  )}`;

  const json = await fetchJsonWithRetry<any>(url, {
    retries: PROVIDER_HTTP_RETRIES,
    timeoutMs: PROVIDER_HTTP_TIMEOUT_MS,
  });
  if (!json) {
    markProviderResult('guardian', false, 'fetch_failed');
    return [];
  }

  const rows: any[] = Array.isArray(json?.response?.results) ? json.response.results : [];

  const mapped = rows
    .filter((r) => r?.webUrl && r?.webTitle)
    .map((r) =>
      makeItem({
        title: r.webTitle,
        summary: r.fields?.trailText || '',
        url: r.webUrl,
        source: {
          id: 'guardian',
          name: 'The Guardian',
          homepage_url: 'https://www.theguardian.com',
          country_code: 'GB',
          language: 'en',
          bias_label: 'left',
          reliability_score: GUARDIAN_RELIABILITY_SCORE,
          enabled: true,
          tags: topics || [],
        },
        publishedAt: r.webPublicationDate,
        topics: topics || [],
        imageUrl: r.fields?.thumbnail,
      }),
    );

  markProviderResult('guardian', true);
  return mapped;
}

function mockItems(limit: number): NewsItem[] {
  const source: SourceEntry = {
    id: 'fallback',
    name: 'Fallback Source',
    bias_label: 'center',
    reliability_score: MOCK_RELIABILITY_SCORE,
    enabled: true,
    tags: ['ai', 'crypto', 'macro'],
    country_code: 'BR',
    language: 'pt',
  };

  return Array.from({ length: Math.max(MOCK_MIN_ITEMS, limit) }).map((_, i) =>
    makeItem({
      title: i === 0 ? 'Market maintains upward trend at close' : `Feed update ${i + 1}`,
      summary:
        i === 0
          ? 'Market rallying, with Ã¡rvore de oportunidades para inovaÃ§Ã£o.'
          : 'Mock summary for deterministic tests and local fallback.',
      url: `https://example.com/news/${i + 1}`,
      source,
      publishedAt: new Date(Date.now() - i * 60 * 60 * 1000).toISOString(),
      topics: i % 2 === 0 ? ['ai'] : ['macro'],
    }),
  );
}

export async function fetchNewsBatch(opts: {
  country?: string;
  topics?: string[];
  lang?: string[];
  limit: number;
}): Promise<{ items: NewsItem[]; sourcesQueried: number }> {
  const topics = opts.topics || [];

  if (config.disableRemoteFetch) {
    return { items: mockItems(opts.limit), sourcesQueried: 1 };
  }

  const registry = (await loadSourceRegistry()).filter((s) => s.enabled);
  const allRssSources = registry.filter((s) => s.rss_url);

  // Pre-filter sources by user's preferred languages to avoid wasting requests
  const allowedLang = splitCsv((opts.lang || []).join(','));
  let rssSources = allRssSources;
  if (allowedLang.length > 0) {
    const langFiltered = allRssSources.filter((s) => !s.language || allowedLang.includes(s.language));
    // Only apply filter if it leaves at least some sources; otherwise fall back to all
    if (langFiltered.length >= 3) {
      rssSources = langFiltered;
    }
  }

  const perSource = Math.max(PER_SOURCE_MIN_ITEMS, Math.ceil(opts.limit / Math.max(1, rssSources.length)));
  const rssPromises = rssSources.map((s) => fetchRssFromSource(s, perSource));

  const [rssGroups, gdeltItems, guardianItems] = await Promise.all([
    Promise.all(rssPromises),
    fetchGdelt(opts.country, topics, Math.max(BATCH_PROVIDER_MIN_LIMIT, opts.limit)),
    fetchGuardian(topics, Math.max(BATCH_PROVIDER_MIN_LIMIT, opts.limit)),
  ]);

  let items = [...rssGroups.flat(), ...gdeltItems, ...guardianItems];

  // Post-filter for safety (catches GDELT/Guardian items in wrong language)
  if (allowedLang.length > 0) {
    items = items.filter((i) => !i.language || allowedLang.includes(i.language));
  }

  return {
    items,
    sourcesQueried: rssSources.length + 1 + (config.guardianApiKey ? 1 : 0),
  };
}
