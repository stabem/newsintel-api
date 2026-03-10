import { NewsItem } from '../types/news';

const MOJIBAKE_PATTERN = /(Ã.|Â.|â.|ð.|�|[\u0080-\u009F])/;
const CONTROL_CHAR_PATTERN = /[\u0080-\u009F]/g;

function mojibakeScore(text: string): number {
  if (!text) return 0;

  const mojibakeHits = (text.match(/(Ã.|Â.|â.|ð.|�)/g) || []).length;
  const controlHits = (text.match(CONTROL_CHAR_PATTERN) || []).length;
  return mojibakeHits * 2 + controlHits;
}

function looksLikeMojibake(text: string): boolean {
  return MOJIBAKE_PATTERN.test(text);
}

function repairLatin1Utf8(text: string): string {
  try {
    return Buffer.from(text, 'latin1').toString('utf8');
  } catch {
    return text;
  }
}

function bestEffortRepair(text: string): string {
  let best = text;
  let bestScore = mojibakeScore(text);

  let candidate = repairLatin1Utf8(text);
  let candidateScore = mojibakeScore(candidate);

  if (candidateScore < bestScore) {
    best = candidate;
    bestScore = candidateScore;
  }

  candidate = repairLatin1Utf8(candidate);
  candidateScore = mojibakeScore(candidate);

  if (candidateScore < bestScore) {
    best = candidate;
  }

  return best;
}

export function normalizeBrokenUtf8Text(input: string): string {
  const text = String(input || '');
  if (!text) return text;

  if (!looksLikeMojibake(text)) {
    return text;
  }

  const repaired = bestEffortRepair(text);
  return mojibakeScore(repaired) < mojibakeScore(text) ? repaired : text;
}

export function normalizeNewsItemText(item: NewsItem): NewsItem {
  return {
    ...item,
    title: normalizeBrokenUtf8Text(item.title),
    summary: normalizeBrokenUtf8Text(item.summary),
  };
}
