import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { fetchNewsBatch } from '../services/newsProviders';
import { applyBasicFilters, dedupNewsItems, splitCsv, stableSortByRelevance, withDashboardCardSignals } from '../lib/newsUtils';
import { normalizeNewsItemFinalPass, normalizeNewsItemText } from '../lib/textNormalization';
import { enrichNewsItemsImageUrls } from '../lib/imageEnrichment';
import { persistNewsItems } from '../lib/newsStore';

export async function newsRoutes(app: FastifyInstance) {
  app.get('/news/search', { preHandler: bearerAuth }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const limit = Math.max(5, Math.min(50, Number(query.limit || 20)));
    const page = Math.max(1, Number(query.page || 1));

    const filters = {
      country: query.country?.toUpperCase(),
      topics: splitCsv(query.topics),
      bias: splitCsv(query.bias),
      sinceHours: query.since_hours ? Number(query.since_hours) : undefined,
      lang: splitCsv(query.lang),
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

    const offset = (page - 1) * limit;
    const normalizedItems = stableSortByRelevance(dedupNewsItems(filtered))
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
      items,
    };
  });
}
