import type { LangCode } from '../types';

const MARATHI_WORDS = ['आहे', 'नाही', 'आहेत', 'नाहीत', 'माझ्या', 'तुम्ही', 'काय', 'होते', 'झाले'];

const HINGLISH_MARKERS = new Set([
  'hai',
  'nahi',
  'kya',
  'mein',
  'ki',
  'ka',
  'raha',
  'batti',
  'laal',
]);

const TANGLISH_MARKERS = new Set([
  'la',
  'eriyudhu',
  'illa',
  'enna',
  'irukku',
  'pannunga',
  'kaatudhu',
]);

const SCRIPT_RANGES: Array<{ lang: LangCode; regex: RegExp }> = [
  { lang: 'hi', regex: /[\u0900-\u097F]/g },
  { lang: 'ta', regex: /[\u0B80-\u0BFF]/g },
  { lang: 'te', regex: /[\u0C00-\u0C7F]/g },
  { lang: 'bn', regex: /[\u0980-\u09FF]/g },
  { lang: 'gu', regex: /[\u0A80-\u0AFF]/g },
  { lang: 'kn', regex: /[\u0C80-\u0CFF]/g },
  { lang: 'ml', regex: /[\u0D00-\u0D7F]/g },
  { lang: 'pa', regex: /[\u0A00-\u0A7F]/g },
  { lang: 'or', regex: /[\u0B00-\u0B7F]/g },
  { lang: 'ur', regex: /[\u0600-\u06FF]/g },
];

export function detectLangFromText(text: string): LangCode | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // 1. Script detection by Unicode block
  const scriptCounts: Array<{ lang: LangCode; count: number }> = [];
  for (const { lang, regex } of SCRIPT_RANGES) {
    const matches = trimmed.match(regex);
    if (matches && matches.length > 0) {
      scriptCounts.push({ lang, count: matches.length });
    }
  }

  if (scriptCounts.length > 0) {
    scriptCounts.sort((a, b) => b.count - a.count);
    // Ambiguous if two non-Latin Indic scripts tie closely
    if (scriptCounts.length > 1 && scriptCounts[0].count === scriptCounts[1].count) {
      return null;
    }
    const topLang = scriptCounts[0].lang;
    if (topLang === 'hi') {
      const hasMarathiWord = MARATHI_WORDS.some((w) => trimmed.includes(w));
      if (hasMarathiWord) return 'mr';
    }
    return topLang;
  }

  // 2. Romanised code-switch detection via marker words
  const words = trimmed
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return null;

  let hiScore = 0;
  let taScore = 0;
  for (const word of words) {
    if (HINGLISH_MARKERS.has(word)) hiScore += 1;
    if (TANGLISH_MARKERS.has(word)) taScore += 1;
  }

  if (hiScore >= 2 && taScore >= 2 && hiScore === taScore) {
    return null;
  }
  if (hiScore >= 2 && hiScore > taScore) return 'hi';
  if (taScore >= 2 && taScore > hiScore) return 'ta';

  // 3. Else 'en' if mostly ASCII (with at least some alphabetic characters)
  let asciiCount = 0;
  let alphaCount = 0;
  for (const ch of trimmed) {
    const code = ch.charCodeAt(0);
    if (code <= 0x7f) asciiCount += 1;
    if (/[A-Za-z]/.test(ch)) alphaCount += 1;
  }

  if (alphaCount > 0 && asciiCount / trimmed.length >= 0.85) {
    return 'en';
  }

  return null;
}
