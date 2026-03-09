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
