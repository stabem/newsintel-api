import type { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { recordFeedQuality } from '../lib/feedQuality';
import { enrichNewsItemsImageUrls } from '../lib/imageEnrichment';
import { fetchStoredNewsPage, persistNewsItems } from '../lib/newsStore';
import {
  applyBasicFilters,
  computeFocusScore,
  dedupNewsItems,
  splitCsv,
  stableSortByRelevance,
} from '../lib/newsUtils';
import { normalizeNewsItemFinalPass, normalizeNewsItemText } from '../lib/textNormalization';
import { userKeyFromRequest, workspaceIdFromHeaders } from '../lib/userKey';
import { fetchNewsBatch } from '../services/newsProviders';
import {
  applyFollowingSignalsBoost,
  applyHybridSourceBlend,
  applyTopicOnlyBoost,
  applyTrendingBoost,
  buildStoryBundles,
  selectStoryLeaders,
} from '../services/newsRanking';
import { getFollowingInterestSignals, getProfile } from '../services/profileProvider';
import { fetchXFollowingSignalsAsNews } from '../services/xSignals';

const newsSearchQuerySchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: {
      limit: { type: 'string', pattern: '^[0-9]+$' },
      page: { type: 'string', pattern: '^[0-9]+$' },
      topics: { type: 'string', maxLength: 500 },
      country: { type: 'string', maxLength: 5 },
      bias: { type: 'string', maxLength: 200 },
      since_hours: { type: 'string', pattern: '^[0-9]+$' },
      lang: { type: 'string', maxLength: 50 },
    },
  },
} as const;

function topicMatchScore(
  item: { title?: string; summary?: string | null; topics?: string[] },
  topics: string[],
): number {
  if (!topics.length) return 0;
  const text = `${item.title || ''} ${item.summary || ''} ${(item.topics || []).join(' ')}`.toLowerCase();
  let score = 0;

  for (const raw of topics) {
    const topic = String(raw || '')
      .trim()
      .toLowerCase();
    if (!topic) continue;

    if (text.includes(topic)) {
      score += 3;
      continue;
    }

    const tokens = topic.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (!tokens.length) continue;

    const tokenHits = tokens.filter((t) => t.length >= 3 && text.includes(t)).length;
    if (tokenHits > 0) {
      score += tokenHits / tokens.length;
    }
  }

  return Number(score.toFixed(3));
}

function injectTopicRelevantItems<T extends { id: string; title?: string; summary?: string | null; topics?: string[] }>(
  selected: T[],
  pool: T[],
  topics: string[],
  desiredCount: number,
): T[] {
  if (!topics.length || desiredCount <= 0) return selected;

  const selectedIds = new Set(selected.map((i) => i.id));
  const selectedRelevant = selected.filter((i) => topicMatchScore(i, topics) > 0).length;
  const needed = Math.max(0, desiredCount - selectedRelevant);
  if (needed === 0) return selected;

  const candidates = pool
    .filter((i) => !selectedIds.has(i.id))
    .map((i) => ({ item: i, score: topicMatchScore(i, topics) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, needed)
    .map((x) => x.item);

  if (!candidates.length) return selected;

  const out = [...selected];
  for (const c of candidates) {
    if (out.length > 0) out.pop();
    out.push(c);
  }

  return out;
}

function expandTopicsFromPool(
  topics: string[],
  pool: Array<{ title?: string; summary?: string | null; topics?: string[] }>,
): string[] {
  if (!topics.length || !pool.length) return topics;

  const normalizedSeed = topics
    .map((t) =>
      String(t || '')
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean);
  const tokenFreq = new Map<string, number>();

  for (const item of pool) {
    const text = `${item.title || ''} ${item.summary || ''} ${(item.topics || []).join(' ')}`.toLowerCase();
    if (!normalizedSeed.some((t) => text.includes(t))) continue;

    const tokens = text.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 4);
    for (const tok of tokens) {
      if (normalizedSeed.includes(tok)) continue;
      tokenFreq.set(tok, (tokenFreq.get(tok) || 0) + 1);
    }
  }

  const dynamicTerms = [...tokenFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t]) => t);

  return [...new Set([...normalizedSeed, ...dynamicTerms])].slice(0, 16);
}

export async function newsRoutes(app: FastifyInstance) {
  app.get('/news/search', { preHandler: bearerAuth, schema: newsSearchQuerySchema }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const limit = Math.max(5, Math.min(50, Number(query.limit || 20)));
    const page = Math.max(1, Number(query.page || 1));

    const workspaceId = workspaceIdFromHeaders(request.headers as Record<string, string | string[] | undefined>);
    const userKey = userKeyFromRequest(request as { headers?: Record<string, string | string[] | undefined> });
    const profile = await getProfile(userKey);
    const followingSignals = await getFollowingInterestSignals(userKey);

    const requestedTopics = splitCsv(query.topics);
    const profileTopics = (profile.topics || [])
      .map((t) => String(t.label || '').trim())
      .filter(Boolean)
      .slice(0, 5);
    const effectiveTopics = requestedTopics.length > 0 ? requestedTopics : profileTopics;

    const requestedLang = splitCsv(query.lang).map((l) => l.toLowerCase());
    const profileLang = (profile.languages || [])
      .map((l) =>
        String(l || '')
          .trim()
          .toLowerCase(),
      )
      .filter(Boolean);
    const effectiveLang = (
      requestedLang.length > 0 ? requestedLang : profileLang.length > 0 ? profileLang : ['pt', 'en']
    ).filter((l) => ['pt', 'en'].includes(l));

    const followingKeywords = followingSignals.keywords.slice(0, 5);
    const queryTopics = [...new Set([...effectiveTopics, ...followingKeywords])].slice(0, 10);

    const filters = {
      country: (query.country?.toUpperCase() || profile.country_code || 'BR').toUpperCase(),
      topics: effectiveTopics,
      bias: splitCsv(query.bias),
      sinceHours: query.since_hours ? Number(query.since_hours) : undefined,
      lang: effectiveLang.length > 0 ? effectiveLang : ['pt', 'en'],
    };

    const fetchLimit = Math.max(limit, Math.min(200, limit * page));
    const { items: externalItems } = await fetchNewsBatch({
      country: filters.country,
      topics: queryTopics,
      lang: filters.lang,
      limit: fetchLimit,
    });

    const xSignalItems = await fetchXFollowingSignalsAsNews(userKey, Math.min(10, Math.max(4, limit)));
    const rawItems = [...externalItems, ...xSignalItems];

    await persistNewsItems(rawItems);

    const baseItems = rawItems.filter((i) => i.reliability_score >= 0.7 && i.source_id !== 'mock');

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

    const personalizationMode = followingKeywords.length > 0 ? 'following+topics' : 'topics-only';

    const bySignals = applyFollowingSignalsBoost(filtered, followingKeywords);
    const personalized = followingKeywords.length > 0 ? bySignals : applyTopicOnlyBoost(bySignals, effectiveTopics);
    const hybridBlended = applyHybridSourceBlend(personalized);
    const boosted = applyTrendingBoost(hybridBlended);

    const sortedStories = stableSortByRelevance(dedupNewsItems(boosted));
    const _bundles = buildStoryBundles(sortedStories);
    const leaders = selectStoryLeaders(sortedStories);

    const offset = (page - 1) * limit;
    let selectedItems = leaders.slice(offset, offset + limit);

    if (selectedItems.length < limit) {
      const seen = new Set(selectedItems.map((i) => i.id));

      const stored = await fetchStoredNewsPage({
        country: filters.country,
        lang: filters.lang,
        topics: filters.topics,
        limit: Math.max(limit * 2, 50),
        offset,
      });

      for (const row of stored) {
        if (selectedItems.length >= limit) break;
        if (!row?.id || seen.has(row.id)) continue;
        seen.add(row.id);
        selectedItems.push(row);
      }

      if (selectedItems.length < limit) {
        const broadStored = await fetchStoredNewsPage({
          limit: Math.max(limit * 4, 120),
          offset: Math.max(0, Math.floor(offset / 2)),
        });

        for (const row of broadStored) {
          if (selectedItems.length >= limit) break;
          if (!row?.id || seen.has(row.id)) continue;
          seen.add(row.id);
          selectedItems.push(row);
        }
      }
    }

    const recallStoredPool =
      effectiveTopics.length > 0
        ? await fetchStoredNewsPage({
            limit: Math.max(200, limit * 10),
            offset: Math.max(0, Math.floor(offset / 2)),
          })
        : [];

    const recallPoolMap = new Map<string, (typeof leaders)[number]>();
    for (const item of [...leaders, ...recallStoredPool]) {
      if (!item?.id || recallPoolMap.has(item.id)) continue;
      recallPoolMap.set(item.id, item);
    }
    const recallPool = [...recallPoolMap.values()];

    const topicTargetCount = effectiveTopics.length > 0 ? Math.max(1, Math.floor(limit * 0.35)) : 0;
    selectedItems = injectTopicRelevantItems(selectedItems, recallPool, effectiveTopics, topicTargetCount);

    if (effectiveTopics.length > 0) {
      const directRelevant = selectedItems.filter((i) => topicMatchScore(i, effectiveTopics) > 0).length;
      if (directRelevant === 0) {
        const expandedTopics = expandTopicsFromPool(effectiveTopics, recallPool);
        selectedItems = injectTopicRelevantItems(
          selectedItems,
          recallPool,
          expandedTopics,
          Math.max(1, Math.floor(limit * 0.25)),
        );
      }
    }

    const normalizedItems = selectedItems.map(normalizeNewsItemText).map(normalizeNewsItemFinalPass);

    const enrichedItems = await enrichNewsItemsImageUrls(normalizedItems);
    const items = enrichedItems.map((item) => ({
      id: item.id,
      title: item.title,
      url: item.url,
      source: item.source_name || item.source_id,
      source_name: item.source_name || item.source_id,
      published_at: item.published_at,
      image_url: item.image_url || null,
      summary: item.summary || null,
      topics: item.topics || [],
      country: item.country_code || null,
      language: item.language || null,
      relevance_score: item.relevance_score || 0,
      focus_score: computeFocusScore(item),
    }));

    const topicRelevantCount =
      effectiveTopics.length > 0 ? items.filter((i) => topicMatchScore(i, effectiveTopics) > 0).length : 0;

    const total = Math.max(1, items.length);
    const noImageRate = items.filter((i) => !i.image_url).length / total;
    const unknownBiasRate = enrichedItems.filter((i) => i.bias_label === 'unknown').length / total;
    const duplicationRate = Math.max(0, 1 - leaders.length / Math.max(1, sortedStories.length));
    const langDistribution = items.reduce((acc: Record<string, number>, i) => {
      const l = String(i.language || 'unknown').toLowerCase();
      acc[l] = (acc[l] || 0) + 1;
      return acc;
    }, {});

    recordFeedQuality({
      captured_at: new Date().toISOString(),
      workspace_id: workspaceId,
      user_key: userKey,
      page,
      count: items.length,
      no_image_rate: Number(noImageRate.toFixed(4)),
      unknown_bias_rate: Number(unknownBiasRate.toFixed(4)),
      duplication_rate: Number(duplicationRate.toFixed(4)),
      lang_distribution: langDistribution,
    });

    const hasMore = leaders.length > offset + limit;

    return {
      success: true,
      items,
      personalization: {
        mode: personalizationMode,
        following_keywords_used: followingKeywords.length,
        topics_used: effectiveTopics.length,
        topic_relevant_items: topicRelevantCount,
      },
      pagination: {
        page,
        limit,
        offset,
        has_more: hasMore,
        count: items.length,
      },
    };
  });
}
