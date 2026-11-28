import { z } from 'zod';
import type { FaultTree } from '../types';
import { callLLM, LLMUnavailableError } from './llm';
import { extractNumbers, normaliseIndicDigits } from './numbers';

const MatchClassifierSchema = z.object({
  tree_id: z.string(),
  confidence: z.number().min(0).max(1),
});

function normaliseForMatch(text: string): string {
  return normaliseIndicDigits(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s%]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreTreeDeterministic(normText: string, text: string, tree: FaultTree): number {
  let score = 0;

  for (const syn of tree.synonyms) {
    const normSyn = normaliseForMatch(syn);
    if (normSyn && normText.includes(normSyn)) {
      score += 1;
    }
  }

  // Numeric hint: e.g. a percentage under 82 implies low purity
  const nums = extractNumbers(text);
  const hasLowPct = nums.some((n) => n.unit === '%' && n.value < 82);
  if (hasLowPct) {
    const isPurityTree =
      tree.synonyms.some((s) => s.toLowerCase().includes('purity')) ||
      tree.nodes.some((n) => n.canonical_prompt.toLowerCase().includes('purity'));
    if (isPurityTree) {
      score += 1;
    }
  }

  return score;
}

export async function matchSymptom(
  text: string,
  trees: FaultTree[]
): Promise<{ tree_id: string | null; confidence: number }> {
  const verifiedTrees = trees.filter((t) => t.status === 'verified');
  if (verifiedTrees.length === 0 || !text.trim()) {
    return { tree_id: null, confidence: 0 };
  }

  const normText = normaliseForMatch(text);
  const scored = verifiedTrees
    .map((tree) => ({
      tree,
      score: scoreTreeDeterministic(normText, text, tree),
    }))
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const runnerUpScore = scored[1]?.score ?? 0;

  // Stage 1 deterministic fast-path: one tree scores >= 2 and runner-up scores 0
  if (top && top.score >= 2 && runnerUpScore === 0) {
    return { tree_id: top.tree.id, confidence: 0.9 };
  }

  // Stage 2: LLM closed-set classifier
  const candidates = verifiedTrees.map((t) => {
    const rootNode = t.nodes.find((n) => n.id === t.root) ?? t.nodes[0];
    return {
      tree_id: t.id,
      device_name: t.device_name,
      symptom: rootNode?.canonical_prompt ?? '',
    };
  });

  const systemPrompt =
    "You are a classifier. Return JSON {tree_id: one of the given ids or 'NONE', confidence: 0-1}. Never write instructions. Return NONE if the fault is not clearly one of these.";

  const userPrompt = JSON.stringify({
    candidates,
    user_text: text,
  });

  try {
    const res = await callLLM(systemPrompt, userPrompt, MatchClassifierSchema);
    const allowedIds = new Set(verifiedTrees.map((t) => t.id));
    if (!allowedIds.has(res.tree_id) || res.confidence < 0.7) {
      return { tree_id: null, confidence: res.confidence };
    }
    return { tree_id: res.tree_id, confidence: res.confidence };
  } catch (err) {
    // Offline fallback if Stage 2 LLM fails/unavailable: if Stage 1 had a clear single hit (>=1 and runnerUp 0), or return null
    if (err instanceof LLMUnavailableError && top && top.score >= 1 && runnerUpScore === 0) {
      return { tree_id: top.tree.id, confidence: 0.75 };
    }
    return { tree_id: null, confidence: 0 };
  }
}
