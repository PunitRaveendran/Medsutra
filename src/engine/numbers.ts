const INDIC_DIGIT_OFFSETS: Array<[number, number]> = [
  [0x0966, 0x096f], // Devanagari
  [0x09e6, 0x09ef], // Bengali
  [0x0ae6, 0x0aef], // Gujarati
  [0x0be6, 0x0bef], // Tamil
  [0x0c66, 0x0c6f], // Telugu
  [0x0ce6, 0x0cef], // Kannada
  [0x0d66, 0x0d6f], // Malayalam
  [0x0a66, 0x0a6f], // Gurmukhi
  [0x0b66, 0x0b6f], // Odia
];

export function normaliseIndicDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    let replaced = ch;
    for (const [start, end] of INDIC_DIGIT_OFFSETS) {
      if (code >= start && code <= end) {
        replaced = String(code - start);
        break;
      }
    }
    out += replaced;
  }
  return out;
}

const ENGLISH_UNITS_WORD: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const ENGLISH_TENS_WORD: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const HINDI_NUMBER_WORDS: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  cheh: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnees: 19,
  bees: 20,
  pachees: 25,
  tees: 30,
  chalees: 40,
  pachaas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  sau: 100,
  // Devanagari forms
  'एक': 1,
  'दो': 2,
  'तीन': 3,
  'चार': 4,
  'पांच': 5,
  'पाँच': 5,
  'छह': 6,
  'सात': 7,
  'आठ': 8,
  'नौ': 9,
  'दस': 10,
  'पंद्रह': 15,
  'पन्द्रह': 15,
  'बीस': 20,
  'पच्चीस': 25,
  'तीस': 30,
  'चालीस': 40,
  'पचास': 50,
  'साठ': 60,
  'सत्तर': 70,
  'अस्सी': 80,
  'नब्बे': 90,
  'सौ': 100,
};

function normaliseUnit(rawUnit: string | undefined): string {
  if (!rawUnit) return '';
  const u = rawUnit.toLowerCase();
  if (u === 'psi') return 'PSI';
  if (u === '%' || u === 'percent' || u === 'pratishat' || u === 'प्रतिशत') return '%';
  if (u === 'lpm' || u === 'litre' || u === 'litres' || u === 'liter' || u === 'liters') {
    return 'LPM';
  }
  if (u === 'min' || u === 'minute' || u === 'minutes') return 'min';
  if (u === 's' || u === 'sec' || u === 'second' || u === 'seconds') return 's';
  if (u === 'v' || u === 'volt' || u === 'volts') return 'V';
  if (u === 'bar') return 'bar';
  return '';
}

const UNIT_PATTERN =
  'psi|%|percent|pratishat|प्रतिशत|lpm|litres?|liters?|minutes?|min|seconds?|sec|volts?|v|bar';

function parseWordNumber(tokens: string[], startIndex: number): { value: number; consumed: number } | null {
  const w0 = tokens[startIndex];
  if (!w0) return null;

  if (w0 in HINDI_NUMBER_WORDS) {
    return { value: HINDI_NUMBER_WORDS[w0], consumed: 1 };
  }

  if (w0 === 'hundred') {
    return { value: 100, consumed: 1 };
  }

  if (w0 === 'one' && tokens[startIndex + 1] === 'hundred') {
    return { value: 100, consumed: 2 };
  }

  if (w0 in ENGLISH_TENS_WORD) {
    const base = ENGLISH_TENS_WORD[w0];
    const next = tokens[startIndex + 1];
    if (next && next in ENGLISH_UNITS_WORD && ENGLISH_UNITS_WORD[next] >= 1 && ENGLISH_UNITS_WORD[next] <= 9) {
      return { value: base + ENGLISH_UNITS_WORD[next], consumed: 2 };
    }
    return { value: base, consumed: 1 };
  }

  if (w0 in ENGLISH_UNITS_WORD) {
    return { value: ENGLISH_UNITS_WORD[w0], consumed: 1 };
  }

  return null;
}

export function extractNumbers(text: string): { value: number; unit: string }[] {
  const normalised = normaliseIndicDigits(text);
  const results: Array<{ index: number; value: number; unit: string }> = [];

  // 1. Numeric literals with optional unit
  const numRegex = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})?(?=$|[\\s,;:.!?/()\\-]|$)`,
    'gi'
  );
  // Track character spans consumed by digit matches so word scan doesn't duplicate
  const occupiedRanges: Array<[number, number]> = [];
  let m: RegExpExecArray | null;
  while ((m = numRegex.exec(normalised)) !== null) {
    const val = Number(m[1]);
    if (!Number.isNaN(val)) {
      const unit = normaliseUnit(m[2]);
      results.push({ index: m.index, value: val, unit });
      occupiedRanges.push([m.index, m.index + m[0].length]);
    }
  }

  // 2. Tokenize words (keeping character offsets) for English & Hindi number words
  const tokenRegex = /[\p{L}\p{M}%]+/gu;
  const tokens: Array<{ word: string; start: number; end: number }> = [];
  let tm: RegExpExecArray | null;
  while ((tm = tokenRegex.exec(normalised)) !== null) {
    const start = tm.index;
    const end = start + tm[0].length;
    const overlapsDigit = occupiedRanges.some(([s, e]) => start >= s && start < e);
    if (!overlapsDigit) {
      tokens.push({ word: tm[0].toLowerCase(), start, end });
    }
  }

  const wordList = tokens.map((t) => t.word);
  for (let i = 0; i < wordList.length; i += 1) {
    const parsed = parseWordNumber(wordList, i);
    if (!parsed) continue;
    const nextToken = wordList[i + parsed.consumed];
    const unit = normaliseUnit(nextToken);
    results.push({
      index: tokens[i].start,
      value: parsed.value,
      unit,
    });
    i += parsed.consumed - 1 + (unit ? 1 : 0);
  }

  results.sort((a, b) => a.index - b.index);
  return results.map(({ value, unit }) => ({ value, unit }));
}
