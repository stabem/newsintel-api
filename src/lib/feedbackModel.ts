import { getDbPool } from './db';
import { logger } from './logger';

export type FeedbackBoost = {
  sourceBoost: Record<string, number>;
  topicBoost: Record<string, number>;
};

// ── Signal weights ──────────────────────────────────────────────────
/** How much each feedback signal contributes to the raw boost accumulator. */
const SIGNAL_WEIGHT_LIKE = 1;
const SIGNAL_WEIGHT_SAVE = 1.6;
const SIGNAL_WEIGHT_SKIP = -0.7;
const SIGNAL_WEIGHT_IRRELEVANT = -1.1;

export const signalWeight: Record<string, number> = {
  like: SIGNAL_WEIGHT_LIKE,
  save: SIGNAL_WEIGHT_SAVE,
  skip: SIGNAL_WEIGHT_SKIP,
  irrelevant: SIGNAL_WEIGHT_IRRELEVANT,
};

// ── Recency decay ───────────────────────────────────────────────────
/** Half-life (hours) for feedback signal recency weighting. Older signals matter less. */
const HALF_LIFE_HOURS = 96;
/** Fallback recency weight when the date cannot be parsed. */
const RECENCY_WEIGHT_FALLBACK = 0.5;

// ── Feedback lookback window ────────────────────────────────────────
/** How many days of feedback history to consider. */
const FEEDBACK_LOOKBACK_DAYS = 45;

// ── Source boost scaling and clamping ───────────────────────────────
/** Multiplier to convert raw source signal accumulator into a score delta. */
const SOURCE_BOOST_SCALE = 0.045;
/** Min/max bounds for per-source boost delta. */
const SOURCE_BOOST_MIN = -0.35;
const SOURCE_BOOST_MAX = 0.35;

// ── Topic boost scaling and clamping ────────────────────────────────
/** Multiplier to convert raw topic signal accumulator into a score delta. */
const TOPIC_BOOST_SCALE = 0.03;
/** Min/max bounds for per-topic boost delta. */
const TOPIC_BOOST_MIN = -0.25;
const TOPIC_BOOST_MAX = 0.25;

export function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function recencyWeight(isoDate: string): number {
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return RECENCY_WEIGHT_FALLBACK;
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
        AND bf.created_at >= now() - interval '${FEEDBACK_LOOKBACK_DAYS} days'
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
        AND bf.created_at >= now() - interval '${FEEDBACK_LOOKBACK_DAYS} days'
    `,
      [userKey],
    );

    const sourceRaw: Record<string, number> = {};
    const topicRaw: Record<string, number> = {};

    type SourceFeedbackRow = { source_id: string; signal: string; created_at: string };
    type TopicFeedbackRow = { topic: string; signal: string; created_at: string };

    for (const r of sourceRes.rows as SourceFeedbackRow[]) {
      const w = signalWeight[String(r.signal || '').toLowerCase()] ?? 0;
      const rw = recencyWeight(String(r.created_at));
      sourceRaw[r.source_id] = (sourceRaw[r.source_id] || 0) + w * rw;
    }

    for (const r of topicRes.rows as TopicFeedbackRow[]) {
      const w = signalWeight[String(r.signal || '').toLowerCase()] ?? 0;
      const rw = recencyWeight(String(r.created_at));
      topicRaw[r.topic] = (topicRaw[r.topic] || 0) + w * rw;
    }

    const sourceBoost: Record<string, number> = {};
    for (const [k, v] of Object.entries(sourceRaw)) {
      sourceBoost[k] = clamp(v * SOURCE_BOOST_SCALE, SOURCE_BOOST_MIN, SOURCE_BOOST_MAX);
    }

    const topicBoost: Record<string, number> = {};
    for (const [k, v] of Object.entries(topicRaw)) {
      topicBoost[k] = clamp(v * TOPIC_BOOST_SCALE, TOPIC_BOOST_MIN, TOPIC_BOOST_MAX);
    }

    return { sourceBoost, topicBoost };
  } catch (err) {
    logger.warn({ err, component: 'feedbackModel' }, 'getFeedbackBoost database query failed');
    return { sourceBoost: {}, topicBoost: {} };
  }
}
