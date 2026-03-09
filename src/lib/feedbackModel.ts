import { getDbPool } from './db';

export type FeedbackBoost = {
  sourceBoost: Record<string, number>;
  topicBoost: Record<string, number>;
};

const signalWeight: Record<string, number> = {
  like: 1,
  save: 1.4,
  skip: -0.6,
  irrelevant: -1,
};

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export async function getFeedbackBoost(userKey: string): Promise<FeedbackBoost> {
  try {
    const db = getDbPool();

    const sourceRes = await db.query(
      `
      SELECT n.source_id, bf.signal, count(*)::int AS c
      FROM briefing_feedback bf
      JOIN news_items n ON n.id = bf.item_id
      WHERE bf.user_key = $1
        AND bf.created_at >= now() - interval '30 days'
      GROUP BY n.source_id, bf.signal
    `,
      [userKey],
    );

    const topicRes = await db.query(
      `
      SELECT t.topic, bf.signal, count(*)::int AS c
      FROM briefing_feedback bf
      JOIN news_items n ON n.id = bf.item_id
      JOIN LATERAL unnest(n.topics) AS t(topic) ON true
      WHERE bf.user_key = $1
        AND bf.created_at >= now() - interval '30 days'
      GROUP BY t.topic, bf.signal
    `,
      [userKey],
    );

    const sourceRaw: Record<string, number> = {};
    const topicRaw: Record<string, number> = {};

    for (const r of sourceRes.rows as any[]) {
      const w = signalWeight[String(r.signal || '').toLowerCase()] ?? 0;
      sourceRaw[r.source_id] = (sourceRaw[r.source_id] || 0) + w * Number(r.c || 0);
    }

    for (const r of topicRes.rows as any[]) {
      const w = signalWeight[String(r.signal || '').toLowerCase()] ?? 0;
      topicRaw[r.topic] = (topicRaw[r.topic] || 0) + w * Number(r.c || 0);
    }

    const sourceBoost: Record<string, number> = {};
    for (const [k, v] of Object.entries(sourceRaw)) {
      sourceBoost[k] = clamp(v * 0.03, -0.25, 0.25);
    }

    const topicBoost: Record<string, number> = {};
    for (const [k, v] of Object.entries(topicRaw)) {
      topicBoost[k] = clamp(v * 0.02, -0.2, 0.2);
    }

    return { sourceBoost, topicBoost };
  } catch {
    return { sourceBoost: {}, topicBoost: {} };
  }
}
