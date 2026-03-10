import { getDbPool } from './db';
import { NewsItem } from '../types/news';

export async function persistNewsItems(items: NewsItem[]): Promise<{ stored: number }> {
  if (!items || items.length === 0) return { stored: 0 };

  try {
    const pool = getDbPool();

    const query = `
      INSERT INTO news_items (
        id, title, summary, url, source_id, source_name, country_code, bias_label,
        reliability_score, topics, section, published_at, fetched_at,
        relevance_score, image_url, language, raw_json, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,
        $9,$10,$11,$12,$13,
        $14,$15,$16,$17,now()
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        summary = EXCLUDED.summary,
        source_name = EXCLUDED.source_name,
        country_code = EXCLUDED.country_code,
        bias_label = EXCLUDED.bias_label,
        reliability_score = EXCLUDED.reliability_score,
        topics = EXCLUDED.topics,
        section = EXCLUDED.section,
        published_at = EXCLUDED.published_at,
        fetched_at = EXCLUDED.fetched_at,
        relevance_score = EXCLUDED.relevance_score,
        image_url = EXCLUDED.image_url,
        language = EXCLUDED.language,
        raw_json = EXCLUDED.raw_json,
        updated_at = now()
    `;

    for (const item of items) {
      await pool.query(query, [
        item.id,
        item.title,
        item.summary,
        item.url,
        item.source_id,
        item.source_name,
        item.country_code || null,
        item.bias_label,
        item.reliability_score,
        item.topics,
        item.section,
        item.published_at,
        item.fetched_at,
        item.relevance_score,
        item.image_url || null,
        item.language || null,
        item,
      ]);
    }

    return { stored: items.length };
  } catch {
    // best-effort persistence for now
    return { stored: 0 };
  }
}

export async function fetchStoredNewsPage(input: {
  country?: string;
  lang?: string[];
  topics?: string[];
  limit: number;
  offset: number;
}): Promise<NewsItem[]> {
  try {
    const pool = getDbPool();
    const where: string[] = ["source_id <> 'mock'", "title NOT ILIKE 'Mock headline %'"];
    const params: any[] = [];

    if (input.country) {
      params.push(input.country.toUpperCase());
      where.push(`country_code = $${params.length}`);
    }

    if (input.lang && input.lang.length > 0) {
      params.push(input.lang.map((l) => l.toLowerCase()));
      where.push(`COALESCE(language,'') = ANY($${params.length})`);
    }

    if (input.topics && input.topics.length > 0) {
      params.push(input.topics);
      where.push(`topics && $${params.length}::text[]`);
    }

    params.push(Math.max(1, input.limit));
    const limitRef = `$${params.length}`;
    params.push(Math.max(0, input.offset));
    const offsetRef = `$${params.length}`;

    const sql = `
      SELECT raw_json
      FROM news_items
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY published_at DESC NULLS LAST, fetched_at DESC NULLS LAST
      LIMIT ${limitRef}
      OFFSET ${offsetRef}
    `;

    const res = await pool.query(sql, params);
    return (res.rows || [])
      .map((r: any) => r.raw_json as NewsItem)
      .filter((row) => row && row.source_id !== 'mock' && !/^Mock headline\s+\d+/i.test(String(row.title || '')));
  } catch {
    return [];
  }
}
