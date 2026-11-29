const YES_WORDS = new Set([
  'yes',
  'haan',
  'ha',
  'ho',
  'aamaa',
  'aama',
  'avunu',
  'howdu',
  'athe',
  'hya',
  'ji',
]);

const NO_WORDS = new Set([
  'no',
  'nahi',
  'na',
  'illa',
  'ledu',
  'illai',
  'nako',
  'naa',
]);

const DONE_WORDS = new Set([
  'done',
  'hogaya',
  'aachu',
  'mudinjiruchu',
  'ayipoyindi',
  'zala',
]);

const DONE_PHRASES = ['ho gaya'];

export function classifyYesNoDone(text: string): 'YES' | 'NO' | 'DONE' | null {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;

  let hasDone = false;
  let remaining = cleaned;
  for (const phrase of DONE_PHRASES) {
    if (remaining.includes(phrase)) {
      hasDone = true;
      remaining = remaining.replaceAll(phrase, ' ').trim();
    }
  }

  const tokens = remaining ? remaining.split(/\s+/) : [];
  let hasYes = false;
  let hasNo = false;

  for (const tok of tokens) {
    if (YES_WORDS.has(tok)) hasYes = true;
    if (NO_WORDS.has(tok)) hasNo = true;
    if (DONE_WORDS.has(tok)) hasDone = true;
  }

  const hits = [hasYes, hasNo, hasDone].filter(Boolean).length;
  if (hits !== 1) return null;

  if (hasYes) return 'YES';
  if (hasNo) return 'NO';
  if (hasDone) return 'DONE';
  return null;
}
