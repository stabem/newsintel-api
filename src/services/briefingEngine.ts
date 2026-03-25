import { config } from '../config';
import { getRedis } from '../lib/cache';
import { getFeedbackBoost } from '../lib/feedbackModel';
import { enrichNewsItemsImageUrls } from '../lib/imageEnrichment';
import { logger } from '../lib/logger';
import { incBriefingGenerated, observeBriefingLatency, trackBriefingCacheLookup } from '../lib/metrics';
import { persistNewsItems } from '../lib/newsStore';
import {
  applyBasicFilters,
  dedupNewsItems,
  diversityScore,
  hoursSince,
  splitCsv,
  stableSortByRelevance,
  withDashboardCardSignals,
} from '../lib/newsUtils';
import { normalizeBrokenUtf8Text, normalizeNewsItemFinalPass, normalizeNewsItemText } from '../lib/textNormalization';
import type { BiasLabel, BriefingEnvelope, BriefingFilters, NewsItem } from '../types/news';
import { fetchNewsBatch } from './newsProviders';

// ── Briefing section caps ───────────────────────────────────────────
/** Max items shown per section in the digest markdown. */
const DIGEST_SECTION_CAP = 8;
/** Max breaking-news items in a briefing. */
const BREAKING_SECTION_CAP = 5;
/** Max items per standard section (local / world / topics). */
const SECTION_CAP = 8;
/** Hours threshold: articles newer than this qualify as "breaking". */
const BREAKING_HOURS_THRESHOLD = 6;

// ── Briefing limit bounds ───────────────────────────────────────────
/** Minimum briefing size the user can request. */
const BRIEFING_MIN_LIMIT = 5;
/** Maximum briefing size the user can request. */
const BRIEFING_MAX_LIMIT = 30;

// ── Feedback boost bounds ───────────────────────────────────────────
/** Upper bound for boosted relevance score (can exceed 1.0 due to boosts). */
const BOOSTED_RELEVANCE_CEILING = 1.8;

// ── Quality gate defaults ───────────────────────────────────────────
/** Default min source reliability when config value is missing. */
const DEFAULT_MIN_RELIABILITY = 0.7;
/** Bias labels the quality gate checks by default. */
const DEFAULT_BIAS_TARGETS: TargetBias[] = ['left', 'center', 'right'];

type TargetBias = 'left' | 'center' | 'right';

type BriefingGateResult = {
  items: NewsItem[];
  qualityRemovedCount: number;
  missingBiasLabels: TargetBias[];
  diversityPassed: boolean;
  strictRejected: boolean;
};

function classifySection(item: NewsItem, country?: string, topics?: string[]): NewsItem {
  const normalizedCountry = (country || '').toUpperCase();
  const hasTopic = topics && topics.length > 0 && item.topics.some((t) => topics.includes(t));

  if (normalizedCountry && item.country_code === normalizedCountry) {
    return { ...item, section: 'local' };
  }
  if (hasTopic) {
    return { ...item, section: 'topic' };
  }
  return { ...item, section: 'world' };
}

function buildDigest(payload: BriefingEnvelope): string {
  const lines: string[] = [];
  lines.push(`# NewsIntel Briefing — ${new Date(payload.generated_at).toLocaleString('pt-BR')}`);
  lines.push(`Status: **${payload.status}** | Cache: **${payload.cache_hit ? 'hit' : 'miss'}**`);
  lines.push('');

  const addSection = (title: string, items: NewsItem[]) => {
    if (!items || items.length === 0) return;
    lines.push(`## ${title}`);
    for (const it of items.slice(0, DIGEST_SECTION_CAP)) {
      lines.push(`- [${it.source_name}] ${it.title}`);
      lines.push(`  - ${it.url}`);
    }
    lines.push('');
  };

  addSection('Breaking', payload.sections.breaking);
  addSection('Your Country', payload.sections.local);
  addSection('World', payload.sections.world);
  addSection('Your Topics', payload.sections.topics);

  lines.push(
    `Meta: items=${payload.meta.items}, sources=${payload.meta.total_sources_queried}, diversity=${payload.meta.diversity_score}`,
  );
  if (payload.meta.note) {
    lines.push(`Gate note: ${payload.meta.note}`);
  }

  return lines.join('\n');
}

function parseFilters(query: Record<string, string | undefined>): BriefingFilters {
  const country = normalizeBrokenUtf8Text(query.country || '').toUpperCase() || undefined;
  const topics = splitCsv(normalizeBrokenUtf8Text(query.topics || ''));
  const bias = splitCsv(normalizeBrokenUtf8Text(query.bias || '')) as BiasLabel[];
  const lang = splitCsv(normalizeBrokenUtf8Text(query.lang || ''));

  return {
    country,
    topics,
    bias,
    sinceHours: query.since_hours ? Number(query.since_hours) : undefined,
    limit: Math.max(BRIEFING_MIN_LIMIT, Math.min(BRIEFING_MAX_LIMIT, Number(query.limit || config.briefingSize))),
    lang,
  };
}

export function applyBriefingGates(items: NewsItem[], limit: number): BriefingGateResult {
  const minReliability = Math.max(
    0,
    Math.min(1, Number(config.briefingSourceMinReliability || DEFAULT_MIN_RELIABILITY)),
  );
  const targetBiases = (
    config.briefingBiasTargets.length > 0 ? config.briefingBiasTargets : DEFAULT_BIAS_TARGETS
  ) as TargetBias[];

  const qualityPassed = items.filter((i) => i.reliability_score >= minReliability);
  const qualityRemovedCount = Math.max(0, items.length - qualityPassed.length);

  const sorted = stableSortByRelevance(qualityPassed);
  const byBias = new Map<TargetBias, NewsItem>();

  for (const item of sorted) {
    const bias = item.bias_label as BiasLabel;
    if ((['left', 'center', 'right'] as BiasLabel[]).includes(bias)) {
      const key = bias as TargetBias;
      if (targetBiases.includes(key) && !byBias.has(key)) {
        byBias.set(key, item);
      }
    }
  }

  const missingBiasLabels = targetBiases.filter((b) => !byBias.has(b));
  const diversityPassed = missingBiasLabels.length === 0;

  if (!diversityPassed && config.briefingBiasStrict) {
    return {
      items: [],
      qualityRemovedCount,
      missingBiasLabels,
      diversityPassed: false,
      strictRejected: true,
    };
  }

  const guaranteedDiversity = targetBiases.map((b) => byBias.get(b)).filter((v): v is NewsItem => Boolean(v));
  const selectedIds = new Set(guaranteedDiversity.map((i) => i.id));
  const remaining = sorted.filter((i) => !selectedIds.has(i.id));
  const gatedItems = [...guaranteedDiversity, ...remaining].slice(0, limit);

  return {
    items: gatedItems,
    qualityRemovedCount,
    missingBiasLabels,
    diversityPassed,
    strictRejected: false,
  };
}

function applyFeedbackBoost(
  items: NewsItem[],
  boosts: { sourceBoost: Record<string, number>; topicBoost: Record<string, number> },
): NewsItem[] {
  return items.map((i) => {
    const sourceDelta = boosts.sourceBoost[i.source_id] || 0;
    const topicDelta = i.topics.reduce((acc, t) => acc + (boosts.topicBoost[t] || 0), 0);
    const delta = sourceDelta + topicDelta;
    const score = Math.max(0, Math.min(BOOSTED_RELEVANCE_CEILING, i.relevance_score + delta));
    return { ...i, relevance_score: Number(score.toFixed(4)) };
  });
}

function normalizeBriefingSections(payload: BriefingEnvelope): BriefingEnvelope {
  return {
    ...payload,
    sections: {
      breaking: payload.sections.breaking.map(normalizeNewsItemText).map(normalizeNewsItemFinalPass),
      local: payload.sections.local.map(normalizeNewsItemText).map(normalizeNewsItemFinalPass),
      world: payload.sections.world.map(normalizeNewsItemText).map(normalizeNewsItemFinalPass),
      topics: payload.sections.topics.map(normalizeNewsItemText).map(normalizeNewsItemFinalPass),
    },
  };
}

function dedupBriefingSections(payload: BriefingEnvelope): BriefingEnvelope {
  const order: Array<keyof BriefingEnvelope['sections']> = ['breaking', 'local', 'world', 'topics'];
  const kept: Record<keyof BriefingEnvelope['sections'], NewsItem[]> = {
    breaking: [],
    local: [],
    world: [],
    topics: [],
  };

  let seen: NewsItem[] = [];
  for (const key of order) {
    const deduped = dedupNewsItems([...seen, ...payload.sections[key]]).slice(seen.length);
    kept[key] = deduped;
    seen = [...seen, ...deduped];
  }

  return {
    ...payload,
    sections: kept,
    meta: {
      ...payload.meta,
      items: seen.length,
    },
  };
}

function finalizeBriefingPayload(payload: BriefingEnvelope): BriefingEnvelope {
  const normalized = normalizeBriefingSections(payload);
  const deduped = dedupBriefingSections(normalized);

  if (deduped.digest_markdown) {
    deduped.digest_markdown = buildDigest(deduped);
  }

  return deduped;
}

async function getCached(key: string): Promise<BriefingEnvelope | null> {
  try {
    const redis = getRedis();
    await redis.connect();
    const raw = await redis.get(key);
    if (!raw) return null;
    const parsed = finalizeBriefingPayload(JSON.parse(raw) as BriefingEnvelope);
    parsed.cache_hit = true;
    return parsed;
  } catch (err) {
    logger.warn({ err, component: 'briefingEngine' }, 'getCached redis read failed');
    return null;
  }
}

async function setCached(key: string, payload: BriefingEnvelope): Promise<void> {
  try {
    const redis = getRedis();
    await redis.connect();
    await redis.set(key, JSON.stringify(payload), 'EX', config.briefingCacheTtlSec);
  } catch (err) {
    logger.warn({ err, component: 'briefingEngine' }, 'setCached redis write failed');
  }
}

export async function generateBriefing(
  query: Record<string, string | undefined>,
  opts?: { userKey?: string; workspaceId?: string; forceAgentFormat?: boolean },
): Promise<BriefingEnvelope> {
  const startedAt = process.hrtime.bigint();
  let resultStatus: 'ok' | 'degraded' | 'error' = 'error';

  const filters = parseFilters(query);
  const userKey = opts?.userKey || 'u_anonymous';
  const workspaceId = opts?.workspaceId || 'default';
  const forAgent = opts?.forceAgentFormat || query.for_agent === '1';
  const cacheKey = `briefing:v2:${workspaceId}:${userKey}:${JSON.stringify(filters)}:${forAgent ? 'agent' : 'default'}:q${config.briefingSourceMinReliability}:b${config.briefingBiasStrict ? 'strict' : 'soft'}:${(config.briefingBiasTargets || []).join('-')}`;

  try {
    if (!config.disableRemoteFetch) {
      const fromCache = await getCached(cacheKey);
      if (fromCache) {
        trackBriefingCacheLookup(workspaceId, 'hit');
        if (query.format === 'digest') {
          fromCache.digest_markdown = buildDigest(fromCache);
        }
        resultStatus = fromCache.status === 'ok' ? 'ok' : 'degraded';
        return fromCache;
      }
    }

    trackBriefingCacheLookup(workspaceId, 'miss');

    const { items: rawItems, sourcesQueried } = await fetchNewsBatch({
      country: filters.country,
      topics: filters.topics,
      lang: filters.lang,
      limit: filters.limit,
    });

    await persistNewsItems(rawItems);

    let items = applyBasicFilters(rawItems, {
      country: filters.country,
      topics: filters.topics,
      bias: filters.bias,
      sinceHours: filters.sinceHours,
      lang: filters.lang,
    });

    if (items.length === 0 && filters.topics && filters.topics.length > 0) {
      items = applyBasicFilters(rawItems, {
        country: filters.country,
        topics: [],
        bias: filters.bias,
        sinceHours: filters.sinceHours,
        lang: filters.lang,
      });
    }

    if (items.length === 0) {
      items = rawItems;
    }

    const feedbackBoost = await getFeedbackBoost(userKey);

    const boostedItems = applyFeedbackBoost(
      dedupNewsItems(items).map((i) => classifySection(i, filters.country, filters.topics)),
      feedbackBoost,
    );

    const gateResult = applyBriefingGates(boostedItems, filters.limit);
    const normalizedItems = gateResult.items.map(normalizeNewsItemText).map(normalizeNewsItemFinalPass);
    const enrichedItems = await enrichNewsItemsImageUrls(normalizedItems);
    items = enrichedItems.map(withDashboardCardSignals);

    const breaking = items
      .filter((i) => hoursSince(i.published_at) <= BREAKING_HOURS_THRESHOLD)
      .slice(0, BREAKING_SECTION_CAP);
    const local = items.filter((i) => i.section === 'local').slice(0, SECTION_CAP);
    const world = items.filter((i) => i.section === 'world').slice(0, SECTION_CAP);
    const topics = items.filter((i) => i.section === 'topic').slice(0, SECTION_CAP);

    const envelope: BriefingEnvelope = {
      success: true,
      schema_version: config.schemaVersion,
      status: items.length > 0 ? 'ok' : 'degraded',
      generated_at: new Date().toISOString(),
      cache_hit: false,
      meta: {
        items: items.length,
        workspace_id: workspaceId,
        filters: {
          country: query.country || null,
          topics: query.topics || null,
          bias: query.bias || null,
          since_hours: query.since_hours || null,
          lang: query.lang || null,
        },
        total_sources_queried: sourcesQueried,
        total_articles_considered: rawItems.length,
        diversity_score: diversityScore(items),
        stale_reason: gateResult.strictRejected
          ? 'bias_diversity_unmet_strict'
          : items.length === 0
            ? 'no_items_after_filters'
            : null,
        personalization_applied:
          Object.keys(feedbackBoost.sourceBoost).length > 0 || Object.keys(feedbackBoost.topicBoost).length > 0,
        gates: {
          source_quality: {
            min_reliability_score: Math.max(
              0,
              Math.min(1, Number(config.briefingSourceMinReliability || DEFAULT_MIN_RELIABILITY)),
            ),
            removed_count: gateResult.qualityRemovedCount,
          },
          bias_diversity: {
            targets: (config.briefingBiasTargets.length > 0
              ? config.briefingBiasTargets
              : DEFAULT_BIAS_TARGETS) as TargetBias[],
            missing_labels: gateResult.missingBiasLabels,
            strict_mode: config.briefingBiasStrict,
            passed: gateResult.diversityPassed,
          },
        },
        note: gateResult.strictRejected
          ? `strict_bias_diversity_failed:${gateResult.missingBiasLabels.join(',')}`
          : !gateResult.diversityPassed
            ? `bias_diversity_partial:${gateResult.missingBiasLabels.join(',')}`
            : null,
      },
      sections: {
        breaking,
        local,
        world,
        topics,
      },
    };

    if (forAgent || (query.format || '').toLowerCase() === 'digest') {
      envelope.digest_markdown = buildDigest(envelope);
    }

    if (forAgent) {
      envelope.agent_contract = {
        name: 'secretaria.newsintel',
        version: '1.0',
        ready: true,
        workspace_id: workspaceId,
      };
    }

    const finalEnvelope = finalizeBriefingPayload(envelope);

    if (!config.disableRemoteFetch) {
      await setCached(cacheKey, finalEnvelope);
    }

    resultStatus = finalEnvelope.status === 'ok' ? 'ok' : 'degraded';
    return finalEnvelope;
  } finally {
    const elapsedSeconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
    incBriefingGenerated(workspaceId, resultStatus);
    observeBriefingLatency(workspaceId, resultStatus, elapsedSeconds);
  }
}
