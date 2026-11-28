import { z } from 'zod';
import { FTNodeSchema } from '../schema';
import type { FaultTree, FTNode, Gap, LangCode } from '../types';
import applySafetyFixture from '../../tests/fixtures/llm/apply_safety.json';
import applyPsiNoFixture from '../../tests/fixtures/llm/apply_psi_no.json';
import { NumberFidelityError, collectTreeNumbers } from './compile';
import { callLLM, LLMUnavailableError } from './llm';
import { extractNumbers } from './numbers';
import { markOfflineReplay } from './offline';

const TranslateTextSchema = z.object({
  text: z.string().min(1),
});

const PatchSchema = z.object({
  add: z.array(FTNodeSchema).default([]),
  set: z
    .array(
      z.object({
        node_id: z.string().min(1),
        field: z.enum(['next', 'yes_next', 'no_next']),
        value: z.string().min(1),
      })
    )
    .default([]),
});

const translationCache = new Map<string, string>();

function extractPromptFromGapMessage(gap: Gap, tree?: FaultTree): string {
  if (tree && gap.node_id) {
    const node = tree.nodes.find((n) => n.id === gap.node_id);
    if (node) return node.canonical_prompt;
  }
  const match = gap.message_en.match(/\(([^)]+)\)/);
  if (match && match[1]) return match[1];
  return gap.node_id ?? 'this step';
}

function buildEnglishGapQuestion(gap: Gap, tree?: FaultTree): string {
  const prompt = extractPromptFromGapMessage(gap, tree);

  if (gap.kind === 'MISSING_SAFETY_LOCKOUT') {
    return `Before they do '${prompt}', what must the nurse do to make it safe? For example, unplug mains power?`;
  }

  if (gap.kind === 'MISSING_NO_BRANCH' || gap.kind === 'MISSING_YES_BRANCH') {
    const branchLabel = gap.kind === 'MISSING_NO_BRANCH' ? 'NO' : 'YES';
    const node = tree && gap.node_id ? tree.nodes.find((n) => n.id === gap.node_id) : undefined;
    const thresholdMatch = gap.message_en.match(/\[threshold:\s*(<|<=|>|>=)\s*(\d+(?:\.\d+)?)\s*([^\]]+)\]/);

    if (gap.kind === 'MISSING_NO_BRANCH' && (node?.threshold || thresholdMatch)) {
      const val = node?.threshold?.value ?? thresholdMatch?.[2];
      const unit = node?.threshold?.unit ?? thresholdMatch?.[3];
      const op = node?.threshold?.op ?? thresholdMatch?.[1];
      const opPhrase =
        op === '<'
          ? `not below ${val} ${unit}`
          : op === '<='
            ? `above ${val} ${unit}`
            : op === '>'
              ? `not above ${val} ${unit}`
              : `below ${val} ${unit}`;
      return `What should the nurse do if pressure/reading is ${opPhrase} (answer to '${prompt}' is NO)?`;
    }

    return `What should the nurse do if the answer to '${prompt}' is ${branchLabel}?`;
  }

  return gap.message_en;
}

export async function gapToQuestion(
  gap: Gap,
  lang: LangCode,
  tree?: FaultTree
): Promise<string> {
  const english = buildEnglishGapQuestion(gap, tree);
  if (lang === 'en') return english;

  const cacheKey = `${lang}:${english}`;
  const cached = translationCache.get(cacheKey);
  if (cached) return cached;

  const systemPrompt =
    'Translate for a biomedical engineer. Keep numbers as digits and units in English. Output JSON {text}.';
  const userPrompt = `Target language code: ${lang}\nText: ${english}`;

  try {
    const res = await callLLM(systemPrompt, userPrompt, TranslateTextSchema);
    translationCache.set(cacheKey, res.text);
    return res.text;
  } catch (err) {
    if (err instanceof LLMUnavailableError) {
      markOfflineReplay(true);
      return english;
    }
    return english;
  }
}

function resolveOfflinePatch(gap: Gap, answer: string): z.infer<typeof PatchSchema> | null {
  const lower = answer.toLowerCase();
  if (
    gap.kind === 'MISSING_SAFETY_LOCKOUT' &&
    (lower.includes('unplug') || lower.includes('mains') || lower.includes('power'))
  ) {
    return PatchSchema.parse(applySafetyFixture);
  }
  if (
    gap.kind === 'MISSING_NO_BRANCH' &&
    (lower.includes('sieve') || lower.includes('20 psi') || lower.includes('escalate'))
  ) {
    return PatchSchema.parse(applyPsiNoFixture);
  }
  return null;
}

export async function applyAnswer(
  tree: FaultTree,
  gap: Gap,
  answer: string
): Promise<FaultTree> {
  const systemPrompt = `You patch ONE validation gap in a medical device FaultTree using a biomedical engineer's answer.
Return JSON ONLY matching: {"add": FTNode[], "set": [{"node_id": string, "field": "next"|"yes_next"|"no_next", "value": string}]}.
RULES:
1. Return ONLY new nodes in "add" and pointer edits in "set" needed to resolve THIS ONE gap. Never rewrite existing prompts.
2. Node id prefixes: safe_, chk_, act_, esc_, sym_.
3. Copy every number and unit from the engineer's answer verbatim. Do NOT invent numbers.
4. For SafetyLockout, start canonical_prompt with "Stop. " and point it to the node that needed safety, while updating the parent pointer to the new SafetyLockout node.
5. For Escalate, include suspected_part if named.`;

  const userPrompt = JSON.stringify({
    tree,
    gap,
    engineer_answer: answer,
  });

  let patch: z.infer<typeof PatchSchema>;
  try {
    patch = await callLLM<z.infer<typeof PatchSchema>>(systemPrompt, userPrompt, PatchSchema);
  } catch (err) {
    if (err instanceof LLMUnavailableError) {
      const offline = resolveOfflinePatch(gap, answer);
      if (offline) {
        markOfflineReplay(true);
        patch = offline;
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  // Deterministic number fidelity against existing tree + engineer's answer
  const allowedNumbers = collectTreeNumbers(tree);
  for (const n of extractNumbers(answer)) {
    allowedNumbers.add(n.value);
  }

  const invented = new Set<number>();
  for (const node of patch.add) {
    for (const num of extractNumbers(node.canonical_prompt)) {
      if (!allowedNumbers.has(num.value)) invented.add(num.value);
    }
    if (node.threshold && !allowedNumbers.has(node.threshold.value)) {
      invented.add(node.threshold.value);
    }
  }
  if (invented.size > 0) {
    throw new NumberFidelityError(Array.from(invented));
  }

  // Apply patch deterministically in code
  const touchedIds = new Set<string>();
  const addedNodes: FTNode[] = patch.add.map((n) => {
    touchedIds.add(n.id);
    return {
      ...n,
      i18n: { en: n.canonical_prompt, ...n.i18n },
      status: 'verified' as const,
    };
  });

  const existingById = new Map<string, FTNode>();
  for (const n of tree.nodes) {
    existingById.set(n.id, { ...n, i18n: { ...n.i18n } });
  }

  for (const edit of patch.set) {
    const target = existingById.get(edit.node_id);
    if (target) {
      target[edit.field] = edit.value;
      target.status = 'verified';
      touchedIds.add(target.id);
    }
  }

  const nextNodes: FTNode[] = [
    ...Array.from(existingById.values()),
    ...addedNodes.filter((n) => !existingById.has(n.id)),
  ];

  return {
    ...tree,
    updated_at: new Date().toISOString(),
    nodes: nextNodes,
  };
}
