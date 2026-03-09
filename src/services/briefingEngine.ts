import { config } from '../config';
import { getRedis } from '../lib/cache';
import { persistNewsItems } from '../lib/newsStore';
import { getFeedbackBoost } from '../lib/feedbackModel';
import {
  applyBasicFilters,
  dedupByUrl,
  diversityScore,
  hoursSince,
  splitCsv,
} from '../lib/newsUtils';
import { BriefingEnvelope, BriefingFilters, NewsItem } from '../types/news';
import { fetchNewsBatch } from './newsProviders';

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
    for (const it of items.slice(0, 8)) {
      lines.push(`- [${it.source_name}] ${it.title}`);
      lines.push(`  - ${it.url}`);
    }
    lines.push('');
  };

  addSection('Breaking', payload.sections.breaking);
  addSection('Seu País', payload.sections.local);
  addSection('Mundo', payload.sections.world);
  addSection('Seus Tópicos', payload.sections.topics);

  lines.push(
    `Meta: itens=${payload.meta.items}, fontes=${payload.meta.total_sources_queried}, diversidade=${payload.meta.diversity_score}`,
  );

  return lines.join('\n');
}

function parseFilters(query: Record<string, string | undefined>): BriefingFilters {
  return {
    country: query.country?.toUpperCase(),
    topics: splitCsv(query.topics),
    bias: splitCsv(query.bias) as any,
    sinceHours: query.since_hours ? Number(query.since_hours) : undefined,
    limit: Math.max(5, Math.min(30, Number(query.limit || config.briefingSize))),
    lang: splitCsv(query.lang),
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
    const score = Math.max(0, Math.min(1.8, i.relevance_score + delta));
    return { ...i, relevance_score: Number(score.toFixed(4)) };
  });
}

async function getCached(key: string): Promise<BriefingEnvelope | null> {
  try {
    const redis = getRedis();
    await redis.connect();
    const raw = await redis.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BriefingEnvelope;
    parsed.cache_hit = true;
    return parsed;
  } catch {
    return null;
  }
}

async function setCached(key: string, payload: BriefingEnvelope): Promise<void> {
  try {
    const redis = getRedis();
    await redis.connect();
    await redis.set(key, JSON.stringify(payload), 'EX', config.briefingCacheTtlSec);
  } catch {
    // no-op cache fallback
  }
}

export async function generateBriefing(
  query: Record<string, string | undefined>,
  opts?: { userKey?: string; workspaceId?: string; forceAgentFormat?: boolean },
): Promise<BriefingEnvelope> {
  const filters = parseFilters(query);
  const userKey = opts?.userKey || 'u_anonymous';
  const workspaceId = opts?.workspaceId || 'default';
  const forAgent = opts?.forceAgentFormat || query.for_agent === '1';
  const cacheKey = `briefing:v1:${workspaceId}:${userKey}:${JSON.stringify(filters)}:${forAgent ? 'agent' : 'default'}`;

  if (!config.disableRemoteFetch) {
    const fromCache = await getCached(cacheKey);
    if (fromCache) {
      if (query.format === 'digest') {
        fromCache.digest_markdown = buildDigest(fromCache);
      }
      return fromCache;
    }
  }

  const { items: rawItems, sourcesQueried } = await fetchNewsBatch({
    country: filters.country,
    topics: filters.topics,
    lang: filters.lang,
    limit: filters.limit,
  });

  await persistNewsItems(rawItems);

  const baseItems = rawItems.filter((i) => i.reliability_score >= 0.7);

  let items = applyBasicFilters(baseItems, {
    country: filters.country,
    topics: filters.topics,
    bias: filters.bias,
    sinceHours: filters.sinceHours,
    lang: filters.lang,
  });

  // Graceful fallback: if topic filter is too restrictive, keep other filters and relax topics.
  if (items.length === 0 && filters.topics && filters.topics.length > 0) {
    items = applyBasicFilters(baseItems, {
      country: filters.country,
      topics: [],
      bias: filters.bias,
      sinceHours: filters.sinceHours,
      lang: filters.lang,
    });
  }

  // Last fallback: return strongest recent signals instead of empty response.
  if (items.length === 0) {
    items = baseItems;
  }

  const feedbackBoost = await getFeedbackBoost(userKey);

  items = applyFeedbackBoost(
    dedupByUrl(items).map((i) => classifySection(i, filters.country, filters.topics)),
    feedbackBoost,
  )
    .sort((a, b) => b.relevance_score - a.relevance_score)
    .slice(0, filters.limit);

  const breaking = items.filter((i) => hoursSince(i.published_at) <= 6).slice(0, 5);
  const local = items.filter((i) => i.section === 'local').slice(0, 8);
  const world = items.filter((i) => i.section === 'world').slice(0, 8);
  const topics = items.filter((i) => i.section === 'topic').slice(0, 8);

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
      stale_reason: items.length === 0 ? 'no_items_after_filters' : null,
      personalization_applied:
        Object.keys(feedbackBoost.sourceBoost).length > 0 ||
        Object.keys(feedbackBoost.topicBoost).length > 0,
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

  if (!config.disableRemoteFetch) {
    await setCached(cacheKey, envelope);
  }
  return envelope;
}
