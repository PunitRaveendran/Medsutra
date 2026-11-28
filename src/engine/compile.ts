import fixture from '../fixtures/o2_low_purity.json';
import { SAMPLE_BME_HINGLISH, SAMPLE_BME_TANGLISH } from '../fixtures/samples';
import { FaultTreeSchema } from '../schema';
import type { FaultTree } from '../types';
import compileHinglish from '../../tests/fixtures/llm/compile_hinglish.json';
import compileTanglish from '../../tests/fixtures/llm/compile_tanglish.json';
import { callLLM, LLMUnavailableError } from './llm';
import { extractNumbers } from './numbers';
import { markOfflineReplay } from './offline';
import { COMPILE_SYSTEM_PROMPT } from './prompts';

export class NumberFidelityError extends Error {
  inventedNumbers: number[];
  constructor(inventedNumbers: number[]) {
    super(
      `Invented numbers not present in speaker transcript: ${inventedNumbers.join(', ')}`
    );
    this.name = 'NumberFidelityError';
    this.inventedNumbers = inventedNumbers;
  }
}

export function collectTreeNumbers(tree: FaultTree | null): Set<number> {
  const allowed = new Set<number>();
  if (!tree) return allowed;
  for (const num of extractNumbers(tree.device_id)) allowed.add(num.value);
  for (const num of extractNumbers(tree.device_name)) allowed.add(num.value);
  for (const node of tree.nodes) {
    for (const num of extractNumbers(node.canonical_prompt)) {
      allowed.add(num.value);
    }
    if (node.threshold) {
      allowed.add(node.threshold.value);
    }
  }
  return allowed;
}

export function checkNumberFidelity(
  tree: FaultTree,
  sourceText: string,
  existing: FaultTree | null
): void {
  const allowed = collectTreeNumbers(existing);
  for (const num of extractNumbers(sourceText)) {
    allowed.add(num.value);
  }

  const invented = new Set<number>();
  for (const node of tree.nodes) {
    for (const num of extractNumbers(node.canonical_prompt)) {
      if (!allowed.has(num.value)) invented.add(num.value);
    }
    if (node.threshold && !allowed.has(node.threshold.value)) {
      invented.add(node.threshold.value);
    }
  }

  if (invented.size > 0) {
    throw new NumberFidelityError(Array.from(invented));
  }
}

function resolveOfflineCompile(text: string): FaultTree | null {
  const norm = text.trim().toLowerCase();
  if (
    norm === SAMPLE_BME_HINGLISH.toLowerCase() ||
    (norm.includes('10 lpm') && norm.includes('saaf hai'))
  ) {
    return JSON.parse(JSON.stringify(compileHinglish)) as FaultTree;
  }
  if (
    norm === SAMPLE_BME_TANGLISH.toLowerCase() ||
    (norm.includes('10 lpm') && norm.includes('clean-ah'))
  ) {
    return JSON.parse(JSON.stringify(compileTanglish)) as FaultTree;
  }
  return null;
}

export async function compileTranscript(
  text: string,
  existing: FaultTree | null
): Promise<FaultTree> {
  const userParts = [
    `One-shot example FaultTree JSON:\n${JSON.stringify(fixture)}`,
    existing
      ? `Existing FaultTree JSON (return a MERGED tree keeping existing node ids):\n${JSON.stringify(existing)}`
      : null,
    `Biomedical engineer transcript:\n${text}`,
    'Return ONLY the FaultTree JSON object.',
  ].filter(Boolean);

  let compiled: FaultTree;
  try {
    compiled = await callLLM<FaultTree>(
      COMPILE_SYSTEM_PROMPT,
      userParts.join('\n\n'),
      FaultTreeSchema
    );
  } catch (err) {
    if (err instanceof LLMUnavailableError) {
      const offline = resolveOfflineCompile(text);
      if (offline) {
        markOfflineReplay(true);
        compiled = offline;
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  // Deterministic post-processing: number fidelity + draft statuses
  checkNumberFidelity(compiled, text, existing);

  const existingIds = new Set(existing?.nodes.map((n) => n.id) ?? []);
  const nodes = compiled.nodes.map((n) => ({
    ...n,
    i18n: { en: n.canonical_prompt, ...n.i18n },
    status: existingIds.has(n.id) ? n.status : ('draft' as const),
  }));

  return {
    ...compiled,
    status: 'draft',
    updated_at: new Date().toISOString(),
    nodes,
  };
}
