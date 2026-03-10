import { NewsItem } from '../types/news';

const MOJIBAKE_PATTERN = /(Ã.|Â.|â.|ð.|�|[\u0080-\u009F])/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const NON_BREAKING_SPACES = /[\u00A0\u2007\u202F]/g;

const RESIDUAL_PT_BR_FIXES: Array<[RegExp, string]> = [
  [/\bJo�o\b/gi, 'João'],
  [/\bter�a\b/gi, 'terça'],
  [/\bn�o\b/gi, 'não'],
  [/\bpa�s\b/gi, 'país'],
  [/\belei��o\b/gi, 'eleição'],
  [/\binfla��o\b/gi, 'inflação'],
  [/\bma��\b/gi, 'maçã'],
  [/\bmanh�\b/gi, 'manhã'],
];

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
    bestScore = candidateScore;
  }

  const sanitized = best.replace(CONTROL_CHAR_PATTERN, '').replace(NON_BREAKING_SPACES, ' ').trim();
  const sanitizedScore = mojibakeScore(sanitized);
  if (sanitizedScore <= bestScore) {
    best = sanitized;
    bestScore = sanitizedScore;
  }

  if (best.includes('�')) {
    let fixedResidual = best;
    for (const [pattern, replacement] of RESIDUAL_PT_BR_FIXES) {
      fixedResidual = fixedResidual.replace(pattern, replacement);
    }

    if (mojibakeScore(fixedResidual) <= bestScore) {
      best = fixedResidual;
    }
  }

  return best;
}

export function normalizeBrokenUtf8Text(input: string): string {
  const text = String(input || '');
  if (!text) return text;

  const compact = text.replace(NON_BREAKING_SPACES, ' ').replace(CONTROL_CHAR_PATTERN, '');
  if (!looksLikeMojibake(compact)) {
    return compact;
  }

  const repaired = bestEffortRepair(compact);
  return mojibakeScore(repaired) <= mojibakeScore(compact) ? repaired : compact;
}

export function normalizeNewsItemText(item: NewsItem): NewsItem {
  return {
    ...item,
    title: normalizeBrokenUtf8Text(item.title),
    summary: normalizeBrokenUtf8Text(item.summary),
  };
}
