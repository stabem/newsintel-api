import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { userKeyFromRequest } from '../lib/userKey';
import { fetchNewsBatch } from '../services/newsProviders';
import { getProfile } from '../services/profileProvider';
import { applyBasicFilters, dedupNewsItems, headlineFingerprint, splitCsv, stableSortByRelevance, withDashboardCardSignals } from '../lib/newsUtils';
import { normalizeNewsItemFinalPass, normalizeNewsItemText } from '../lib/textNormalization';
import { enrichNewsItemsImageUrls } from '../lib/imageEnrichment';
import { persistNewsItems } from '../lib/newsStore';

function clusterKey(title: string): string {
  const fp = headlineFingerprint(title || '');
  if (!fp) return '';
  const words = fp.split(' ').filter((w) => w.length >= 4).slice(0, 5);
  return words.join(' ');
}

function applyTrendingBoost<T extends { id: string; title: string; source_id: string; relevance_score: number }>(items: T[]): T[] {
  const clusters = new Map<string, { count: number; sources: Set<string> }>();
  for (const item of items) {
    const key = clusterKey(item.title);
    if (!key) continue;
    const row = clusters.get(key) || { count: 0, sources: new Set<string>() };
    row.count += 1;
    row.sources.add(item.source_id);
    clusters.set(key, row);
  }

  return items.map((item) => {
    const key = clusterKey(item.title);
    const row = key ? clusters.get(key) : null;
    const mentionCount = row?.count || 1;
    const sourceCount = row?.sources.size || 1;
    const trend = Math.min(0.55, (mentionCount - 1) * 0.08 + (sourceCount - 1) * 0.12);
    return {
      ...item,
      relevance_score: Number((item.relevance_score + trend).toFixed(4)),
      trend_score: Number(Math.min(1, trend / 0.55).toFixed(4)),
      related_count: mentionCount,
    } as T;
  });
}

export async function newsRoutes(app: FastifyInstance) {
  app.get('/news/search', { preHandler: bearerAuth }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const limit = Math.max(5, Math.min(50, Number(query.limit || 20)));
    const page = Math.max(1, Number(query.page || 1));

    const userKey = userKeyFromRequest(request as any);
    const profile = await getProfile(userKey);

    const requestedTopics = splitCsv(query.topics);
    const profileTopics = (profile.topics || []).map((t) => String(t.label || '').trim()).filter(Boolean).slice(0, 5);
    const effectiveTopics = requestedTopics.length > 0 ? requestedTopics : profileTopics;

    const requestedLang = splitCsv(query.lang);
    const profileLang = (profile.languages || []).map((l) => String(l || '').trim().toLowerCase()).filter(Boolean);
    const effectiveLang = requestedLang.length > 0 ? requestedLang : (profileLang.length > 0 ? profileLang : ['pt', 'en']);

    const filters = {
      country: (query.country?.toUpperCase() || profile.country_code || 'BR').toUpperCase(),
      topics: effectiveTopics,
      bias: splitCsv(query.bias),
      sinceHours: query.since_hours ? Number(query.since_hours) : undefined,
      lang: effectiveLang,
    };

    const fetchLimit = Math.max(limit, Math.min(200, limit * page));
    const { items: rawItems, sourcesQueried } = await fetchNewsBatch({
      country: filters.country,
      topics: filters.topics,
      lang: filters.lang,
      limit: fetchLimit,
    });

    await persistNewsItems(rawItems);

    const baseItems = rawItems.filter((i) => i.reliability_score >= 0.7);

    let filtered = applyBasicFilters(baseItems, {
      country: filters.country,
      topics: filters.topics,
      bias: filters.bias,
      sinceHours: filters.sinceHours,
      lang: filters.lang,
    });

    if (filtered.length === 0 && filters.topics.length > 0) {
      filtered = applyBasicFilters(baseItems, {
        country: filters.country,
        topics: [],
        bias: filters.bias,
        sinceHours: filters.sinceHours,
        lang: filters.lang,
      });
    }

    if (filtered.length === 0) {
      filtered = baseItems;
    }

    const boosted = applyTrendingBoost(filtered);
    const offset = (page - 1) * limit;
    const normalizedItems = stableSortByRelevance(dedupNewsItems(boosted))
      .slice(offset, offset + limit)
      .map(normalizeNewsItemText)
      .map(normalizeNewsItemFinalPass);

    const enrichedItems = await enrichNewsItemsImageUrls(normalizedItems);
    const items = enrichedItems.map(withDashboardCardSignals);

    return {
      success: true,
      page,
      count: items.length,
      total_sources_queried: sourcesQueried,
      personalization: {
        country: filters.country,
        topics: filters.topics,
        lang: filters.lang,
      },
      items,
    };
  });
}
