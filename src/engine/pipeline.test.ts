import { beforeEach, describe, expect, it, vi } from 'vitest';
import compileHinglish from '../../tests/fixtures/llm/compile_hinglish.json';
import applySafety from '../../tests/fixtures/llm/apply_safety.json';
import applyPsiNo from '../../tests/fixtures/llm/apply_psi_no.json';
import { SAMPLE_BME_HINGLISH } from '../fixtures/samples';
import type { FaultTree } from '../types';
import { compileTranscript, NumberFidelityError } from './compile';
import { applyAnswer, gapToQuestion } from './gaps';
import { validate } from './validate';
import { NotValidError, verifyTree } from './verify';

vi.mock('./llm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./llm')>();
  return {
    ...actual,
    callLLM: vi.fn(),
  };
});

import { callLLM } from './llm';

describe('compileTranscript, gaps, and verifyTree', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('compiles Hinglish sample into a draft with MISSING_SAFETY_LOCKOUT and MISSING_NO_BRANCH', async () => {
    vi.mocked(callLLM).mockResolvedValueOnce(
      JSON.parse(JSON.stringify(compileHinglish)) as FaultTree
    );

    const draft = await compileTranscript(SAMPLE_BME_HINGLISH, null);
    expect(draft.status).toBe('draft');
    expect(draft.nodes.every((n) => n.status === 'draft')).toBe(true);

    const gaps = validate(draft);
    expect(gaps.map((g) => g.kind)).toEqual([
      'MISSING_SAFETY_LOCKOUT',
      'MISSING_NO_BRANCH',
    ]);
    expect(gaps[1].node_id).toBe('chk_psi');
  });

  it('throws NumberFidelityError if LLM invents a number not in transcript', async () => {
    const hallucinated = JSON.parse(JSON.stringify(compileHinglish)) as FaultTree;
    hallucinated.nodes[3].canonical_prompt = 'Is the regulator gauge below 45 PSI?';
    hallucinated.nodes[3].threshold = { value: 45, unit: 'PSI', op: '<' };

    vi.mocked(callLLM).mockResolvedValueOnce(hallucinated);

    await expect(compileTranscript(SAMPLE_BME_HINGLISH, null)).rejects.toBeInstanceOf(
      NumberFidelityError
    );
  });

  it('resolves both gaps via gapToQuestion and applyAnswer until validate() returns []', async () => {
    vi.mocked(callLLM).mockResolvedValueOnce(
      JSON.parse(JSON.stringify(compileHinglish)) as FaultTree
    );
    const draft = await compileTranscript(SAMPLE_BME_HINGLISH, null);
    const gaps1 = validate(draft);
    expect(gaps1).toHaveLength(2);

    const q1 = await gapToQuestion(gaps1[0], 'en', draft);
    expect(q1).toContain('unplug mains power');

    vi.mocked(callLLM).mockResolvedValueOnce(
      JSON.parse(JSON.stringify(applySafety))
    );
    const afterSafety = await applyAnswer(draft, gaps1[0], 'Yes, unplug mains first');
    const gaps2 = validate(afterSafety);
    expect(gaps2).toHaveLength(1);
    expect(gaps2[0].kind).toBe('MISSING_NO_BRANCH');

    const q2 = await gapToQuestion(gaps2[0], 'en', afterSafety);
    expect(q2).toContain('20 PSI');

    vi.mocked(callLLM).mockResolvedValueOnce(
      JSON.parse(JSON.stringify(applyPsiNo))
    );
    const complete = await applyAnswer(
      afterSafety,
      gaps2[0],
      'Above 20 PSI, escalate to BME for sieve-bed replacement'
    );
    expect(validate(complete)).toEqual([]);
  });

  it('verifyTree refuses invalid trees and populates i18n on valid trees', async () => {
    const draft = JSON.parse(JSON.stringify(compileHinglish)) as FaultTree;
    await expect(verifyTree(draft, ['hi'])).rejects.toBeInstanceOf(NotValidError);

    // Fix draft using applySafety + applyPsiNo mocks
    vi.mocked(callLLM).mockResolvedValueOnce(JSON.parse(JSON.stringify(applySafety)));
    const s1 = await applyAnswer(draft, validate(draft)[0], 'Yes, unplug mains first');
    vi.mocked(callLLM).mockResolvedValueOnce(JSON.parse(JSON.stringify(applyPsiNo)));
    const validDraft = await applyAnswer(
      s1,
      validate(s1)[0],
      'Above 20 PSI, escalate to BME for sieve-bed replacement'
    );

    vi.mocked(callLLM).mockResolvedValueOnce({
      items: validDraft.nodes.map((n) => ({
        id: n.id,
        text:
          n.type === 'SafetyLockout'
            ? `रुकें। ${n.canonical_prompt}`
            : `HI: ${n.canonical_prompt}`,
      })),
    });

    const verified = await verifyTree(validDraft, ['hi']);
    expect(verified.status).toBe('verified');
    expect(verified.nodes.every((n) => n.status === 'verified')).toBe(true);
    expect(verified.nodes.every((n) => Boolean(n.i18n.hi))).toBe(true);
  });
});
