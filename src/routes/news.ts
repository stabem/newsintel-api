import { FastifyInstance } from 'fastify';
import { bearerAuth } from '../lib/auth';
import { userKeyFromRequest, workspaceIdFromHeaders } from '../lib/userKey';
import { fetchNewsBatch } from '../services/newsProviders';
import { getFollowingInterestSignals, getProfile } from '../services/profileProvider';
import { fetchXFollowingSignalsAsNews } from '../services/xSignals';
import { applyBasicFilters, dedupNewsItems, headlineFingerprint, splitCsv, stableSortByRelevance, withDashboardCardSignals } from '../lib/newsUtils';
import { normalizeNewsItemFinalPass, normalizeNewsItemText } from '../lib/textNormalization';
import { enrichNewsItemsImageUrls } from '../lib/imageEnrichment';
import { fetchStoredNewsPage, persistNewsItems } from '../lib/newsStore';
import { recordFeedQuality } from '../lib/feedQuality';

function clusterKey(title: string): string {
  const fp = headlineFingerprint(title || '');
  if (!fp) return '';
  const words = fp.split(' ').filter((w) => w.length >= 4).slice(0, 5);
  return words.join(' ');
}

function applyFollowingSignalsBoost<T extends { title: string; summary?: string; relevance_score: number }>(
  items: T[],
  keywords: string[],
): T[] {
  if (!keywords.length) return items;

  return items.map((item) => {
    const text = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
    let hits = 0;
    for (const kw of keywords) {
      if (text.includes(kw)) hits += 1;
    }
    const delta = Math.min(0.45, hits * 0.06);
    return {
      ...item,
      relevance_score: Number((item.relevance_score + delta).toFixed(4)),
    } as T;
  });
}

function buildStoryBundles<T extends { id: string; title: string; source_id: string; source_name?: string; url?: string; published_at?: string }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = clusterKey(item.title) || item.id;
    const arr = groups.get(key) || [];
    arr.push(item);
    groups.set(key, arr);
  }

  const index = new Map<string, {
    story_key: string;
    related_count: number;
    source_count: number;
    related_headlines: string[];
    related_links: Array<{ title: string; source: string; url: string }>;
    event_summary: string;
  }>();
  for (const [key, arr] of groups.entries()) {
    const sourceCount = new Set(arr.map((a) => a.source_id)).size;
    const related = arr
      .map((a) => a.title)
      .filter(Boolean)
      .slice(0, 5);
    const relatedLinks = arr
      .filter((a) => Boolean(a.url))
      .slice(0, 5)
      .map((a) => ({
        title: String(a.title || '').slice(0, 140),
        source: String(a.source_name || a.source_id || 'source'),
        url: String(a.url || ''),
      }));

    const eventSummary = related.length > 0 ? related.slice(0, 2).join(' • ') : 'Related story cluster';

    for (const item of arr) {
      index.set(item.id, {
        story_key: key,
        related_count: arr.length,
        source_count: sourceCount,
        related_headlines: related,
        related_links: relatedLinks,
        event_summary: eventSummary,
      });
    }
  }

  return index;
}

function selectStoryLeaders<T extends { id: string; title: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];

  for (const item of items) {
    const key = clusterKey(item.title) || item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }

  return out;
}

function applyHybridSourceBlend<T extends { source_id: string; reliability_score: number; relevance_score: number }>(items: T[]): T[] {
  return items.map((item) => {
    const isX = String(item.source_id || '').startsWith('x:');
    const reliabilityComponent = Math.max(0, Math.min(0.25, (Number(item.reliability_score || 0.7) - 0.6) * 0.4));
    const originBonus = isX ? 0.06 : 0.03;
    const blended = Number((item.relevance_score + reliabilityComponent + originBonus).toFixed(4));

    return {
      ...item,
      relevance_score: blended,
      score_components: {
        reliability_component: Number(reliabilityComponent.toFixed(4)),
        origin_bonus: Number(originBonus.toFixed(4)),
        origin_type: isX ? 'x_following' : 'external_provider',
      },
    } as T;
  });
}

function applyTrendingBoost<T extends { id: string; title: string; source_id: string; relevance_score: number; published_at?: string }>(items: T[]): T[] {
  const now = Date.now();
  const clusters = new Map<string, { count: number; sources: Set<string>; recentCount: number }>();
  for (const item of items) {
    const key = clusterKey(item.title);
    if (!key) continue;
    const row = clusters.get(key) || { count: 0, sources: new Set<string>(), recentCount: 0 };
    row.count += 1;
    row.sources.add(item.source_id);

    const ts = Date.parse(String(item.published_at || ''));
    const ageHours = Number.isNaN(ts) ? 999 : Math.max(0, (now - ts) / (1000 * 60 * 60));
    if (ageHours <= 24) row.recentCount += 1;

    clusters.set(key, row);
  }

  return items.map((item) => {
    const key = clusterKey(item.title);
    const row = key ? clusters.get(key) : null;
    const mentionCount = row?.count || 1;
    const sourceCount = row?.sources.size || 1;
    const recentCount = row?.recentCount || 0;

    const trend = Math.min(0.65, (mentionCount - 1) * 0.07 + (sourceCount - 1) * 0.14 + recentCount * 0.03);
    return {
      ...item,
      relevance_score: Number((item.relevance_score + trend).toFixed(4)),
      trend_score: Number(Math.min(1, trend / 0.65).toFixed(4)),
      related_count: mentionCount,
      source_count: sourceCount,
      recent_mentions: recentCount,
    } as T;
  });
}

export async function newsRoutes(app: FastifyInstance) {
  app.get('/news/search', { preHandler: bearerAuth }, async (request) => {
    const query = request.query as Record<string, string | undefined>;
    const limit = Math.max(5, Math.min(50, Number(query.limit || 20)));
    const page = Math.max(1, Number(query.page || 1));

    const workspaceId = workspaceIdFromHeaders((request as any).headers);
    const userKey = userKeyFromRequest(request as any);
    const profile = await getProfile(userKey);
    const followingSignals = await getFollowingInterestSignals(userKey);

    const requestedTopics = splitCsv(query.topics);
    const profileTopics = (profile.topics || []).map((t) => String(t.label || '').trim()).filter(Boolean).slice(0, 5);
    const effectiveTopics = requestedTopics.length > 0 ? requestedTopics : profileTopics;

    const requestedLang = splitCsv(query.lang).map((l) => l.toLowerCase());
    const profileLang = (profile.languages || []).map((l) => String(l || '').trim().toLowerCase()).filter(Boolean);
    const effectiveLang = (requestedLang.length > 0 ? requestedLang : (profileLang.length > 0 ? profileLang : ['pt', 'en']))
      .filter((l) => ['pt', 'en'].includes(l));

    const filters = {
      country: (query.country?.toUpperCase() || profile.country_code || 'BR').toUpperCase(),
      topics: effectiveTopics,
      bias: splitCsv(query.bias),
      sinceHours: query.since_hours ? Number(query.since_hours) : undefined,
      lang: effectiveLang.length > 0 ? effectiveLang : ['pt', 'en'],
    };

    const fetchLimit = Math.max(limit, Math.min(200, limit * page));
    const { items: externalItems, sourcesQueried } = await fetchNewsBatch({
      country: filters.country,
      topics: filters.topics,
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

    const personalized = applyFollowingSignalsBoost(filtered, followingSignals.keywords);
    const hybridBlended = applyHybridSourceBlend(personalized);
    const boosted = applyTrendingBoost(hybridBlended);

    const sortedStories = stableSortByRelevance(dedupNewsItems(boosted));
    const bundles = buildStoryBundles(sortedStories);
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

    const normalizedItems = selectedItems
      .map(normalizeNewsItemText)
      .map(normalizeNewsItemFinalPass);

    const enrichedItems = await enrichNewsItemsImageUrls(normalizedItems);
    const items = enrichedItems.map((item) => {
      const b = bundles.get(item.id);
      return {
        ...withDashboardCardSignals(item),
        story_key: b?.story_key || item.id,
        related_count: b?.related_count || 1,
        source_count: b?.source_count || 1,
        related_headlines: b?.related_headlines || [item.title],
        related_links: b?.related_links || [{ title: item.title, source: item.source_name, url: item.url }],
        event_summary: b?.event_summary || item.title,
        event_card: {
          story_key: b?.story_key || item.id,
          summary: b?.event_summary || item.title,
          links: b?.related_links || [{ title: item.title, source: item.source_name, url: item.url }],
        },
      } as any;
    });

    const total = Math.max(1, items.length);
    const noImageRate = items.filter((i: any) => !i.image_url).length / total;
    const unknownBiasRate = items.filter((i: any) => i.bias_label === 'unknown').length / total;
    const duplicationRate = Math.max(0, 1 - leaders.length / Math.max(1, sortedStories.length));
    const langDistribution = items.reduce((acc: Record<string, number>, i: any) => {
      const l = String(i.language || 'unknown').toLowerCase();
      acc[l] = (acc[l] || 0) + 1;
      return acc;
    }, {});
    const sourceMix = items.reduce((acc: Record<string, number>, i: any) => {
      const origin = String(i.source_id || '').startsWith('x:') ? 'x_following' : 'external_provider';
      acc[origin] = (acc[origin] || 0) + 1;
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

    return {
      success: true,
      page,
      count: items.length,
      total_sources_queried: sourcesQueried,
      personalization: {
        country: filters.country,
        topics: filters.topics,
        lang: filters.lang,
        x_following_signals: {
          follows_count: followingSignals.count,
          keywords_used: followingSignals.keywords.slice(0, 10),
          x_posts_ingested: xSignalItems.length,
        },
      },
      quality: {
        no_image_rate: Number(noImageRate.toFixed(4)),
        unknown_bias_rate: Number(unknownBiasRate.toFixed(4)),
        duplication_rate: Number(duplicationRate.toFixed(4)),
        lang_distribution: langDistribution,
        source_mix: sourceMix,
      },
      items,
    };
  });
}
