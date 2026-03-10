import { getDbPool } from './db';

export type FeedbackBoost = {
  sourceBoost: Record<string, number>;
  topicBoost: Record<string, number>;
};

const signalWeight: Record<string, number> = {
  like: 1,
  save: 1.6,
  skip: -0.7,
  irrelevant: -1.1,
};

const HALF_LIFE_HOURS = 96;

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function recencyWeight(isoDate: string): number {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 0.5;
  const ageHours = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60));
  return Math.exp(-Math.log(2) * (ageHours / HALF_LIFE_HOURS));
}

export async function getFeedbackBoost(userKey: string): Promise<FeedbackBoost> {
  try {
    const db = getDbPool();

    const sourceRes = await db.query(
      `
      SELECT n.source_id, bf.signal, bf.created_at
      FROM briefing_feedback bf
      JOIN news_items n ON n.id = bf.item_id
      WHERE bf.user_key = $1
        AND bf.created_at >= now() - interval '45 days'
    `,
      [userKey],
    );

    const topicRes = await db.query(
      `
      SELECT t.topic, bf.signal, bf.created_at
      FROM briefing_feedback bf
      JOIN news_items n ON n.id = bf.item_id
      JOIN LATERAL unnest(n.topics) AS t(topic) ON true
      WHERE bf.user_key = $1
        AND bf.created_at >= now() - interval '45 days'
    `,
      [userKey],
    );

    const sourceRaw: Record<string, number> = {};
    const topicRaw: Record<string, number> = {};

    for (const r of sourceRes.rows as any[]) {
      const w = signalWeight[String(r.signal || '').toLowerCase()] ?? 0;
      const rw = recencyWeight(String(r.created_at));
      sourceRaw[r.source_id] = (sourceRaw[r.source_id] || 0) + w * rw;
    }

    for (const r of topicRes.rows as any[]) {
      const w = signalWeight[String(r.signal || '').toLowerCase()] ?? 0;
      const rw = recencyWeight(String(r.created_at));
      topicRaw[r.topic] = (topicRaw[r.topic] || 0) + w * rw;
    }

    const sourceBoost: Record<string, number> = {};
    for (const [k, v] of Object.entries(sourceRaw)) {
      sourceBoost[k] = clamp(v * 0.045, -0.35, 0.35);
    }

    const topicBoost: Record<string, number> = {};
    for (const [k, v] of Object.entries(topicRaw)) {
      topicBoost[k] = clamp(v * 0.03, -0.25, 0.25);
    }

    return { sourceBoost, topicBoost };
  } catch (err) {
    console.warn('[feedbackModel] getFeedbackBoost database query failed', err);
    return { sourceBoost: {}, topicBoost: {} };
  }
}
