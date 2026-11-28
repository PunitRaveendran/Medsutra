import { z } from 'zod';
import type { FaultTree, Gap, LangCode } from '../types';
import verifyTranslationsFixture from '../../tests/fixtures/llm/verify_translations.json';
import { callLLM, LLMUnavailableError } from './llm';
import { extractNumbers } from './numbers';
import { markOfflineReplay } from './offline';
import { validate } from './validate';

export class NotValidError extends Error {
  gaps: Gap[];
  constructor(gaps: Gap[]) {
    super(`Cannot verify fault tree with ${gaps.length} validation gap(s).`);
    this.name = 'NotValidError';
    this.gaps = gaps;
  }
}

export const DEFAULT_VERIFY_LANGS: LangCode[] = [
  'hi',
  'ta',
  'te',
  'bn',
  'mr',
  'kn',
  'ml',
  'gu',
];

const BatchTranslateSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().min(1),
      text: z.string().min(1),
    })
  ),
});

const SingleTranslateSchema = z.object({
  text: z.string().min(1),
});

function hasAllNumbers(english: string, translated: string): boolean {
  const enNums = extractNumbers(english).map((n) => n.value);
  if (enNums.length === 0) return true;
  const trNums = new Set(extractNumbers(translated).map((n) => n.value));
  return enNums.every((val) => trNums.has(val));
}

/**
 * WHY this exists:
 * Field Mode performs zero generative calls at runtime. Every sentence a nurse hears
 * was generated at verify time from text the BME approved.
 */
export async function verifyTree(
  tree: FaultTree,
  langs: LangCode[] = DEFAULT_VERIFY_LANGS
): Promise<FaultTree> {
  const gaps = validate(tree);
  if (gaps.length > 0) {
    throw new NotValidError(gaps);
  }

  const updatedNodes = tree.nodes.map((node) => ({
    ...node,
    i18n: {
      ...node.i18n,
      en: node.canonical_prompt,
    },
  }));

  const payloadItems = updatedNodes.map((n) => ({
    id: n.id,
    type: n.type,
    en: n.canonical_prompt,
  }));

  const offlineMap = verifyTranslationsFixture as Record<string, Record<string, string>>;

  for (const lang of langs) {
    if (lang === 'en') continue;

    const systemPrompt = `Translate medical equipment troubleshooting prompts into language "${lang}".
Rules:
1. Use plain, clear words a rural ward nurse understands.
2. Keep all numbers as ASCII digits (e.g. 15, 20).
3. Keep technical units PSI, LPM, % in English as-is.
4. SafetyLockout prompts MUST start with the local word for "Stop".
5. Output JSON ONLY: {"items": [{"id": "...", "text": "..."}]}.`;

    let translatedById = new Map<string, string>();
    try {
      const res = await callLLM(
        systemPrompt,
        JSON.stringify({ lang, items: payloadItems }),
        BatchTranslateSchema
      );
      translatedById = new Map(res.items.map((it) => [it.id, it.text]));
    } catch (err) {
      if (err instanceof LLMUnavailableError) {
        markOfflineReplay(true);
        const langOffline = offlineMap[lang];
        if (langOffline) {
          translatedById = new Map(Object.entries(langOffline));
        }
      } else {
        console.warn(`Batch translation failed for ${lang}, falling back to English:`, err);
      }
    }

    for (const node of updatedNodes) {
      let text = translatedById.get(node.id);

      // Deterministic check: every number in English must appear in translation
      if (!text || !hasAllNumbers(node.canonical_prompt, text)) {
        try {
          const retry = await callLLM(
            `Translate to "${lang}" for a ward nurse. Keep ALL numbers as digits and PSI/LPM/% in English. Output JSON {"text": "..."}.`,
            node.canonical_prompt,
            SingleTranslateSchema
          );
          if (hasAllNumbers(node.canonical_prompt, retry.text)) {
            text = retry.text;
          } else {
            console.warn(
              `[verifyTree] Number mismatch after retry for node ${node.id} (${lang}); falling back to English.`
            );
            text = node.canonical_prompt;
          }
        } catch {
          console.warn(
            `[verifyTree] Translation fallback to English for node ${node.id} (${lang}).`
          );
          text = node.canonical_prompt;
        }
      }

      node.i18n[lang] = text;
    }
  }

  return {
    ...tree,
    status: 'verified',
    updated_at: new Date().toISOString(),
    nodes: updatedNodes.map((n) => ({ ...n, status: 'verified' as const })),
  };
}
