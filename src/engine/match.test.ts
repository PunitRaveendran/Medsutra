import { beforeEach, describe, expect, it, vi } from 'vitest';
import fixture from '../fixtures/o2_low_purity.json';
import type { FaultTree } from '../types';
import { matchSymptom } from './match';

const verifiedFixture = fixture as FaultTree;

vi.mock('./llm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./llm')>();
  return {
    ...actual,
    callLLM: vi.fn(),
  };
});

import { callLLM } from './llm';

describe('matchSymptom', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('matches Tamil/Tanglish input via Stage 1 deterministic scoring without calling LLM', async () => {
    const res = await matchSymptom(
      'Ward 2 oxygen machine la red light eriyudhu, 72% kaatudhu',
      [verifiedFixture]
    );
    expect(res).toEqual({ tree_id: verifiedFixture.id, confidence: 0.9 });
    expect(callLLM).not.toHaveBeenCalled();
  });

  it('matches Hindi/Hinglish input via Stage 2 LLM classifier', async () => {
    vi.mocked(callLLM).mockResolvedValueOnce({
      tree_id: verifiedFixture.id,
      confidence: 0.92,
    });

    const res = await matchSymptom(
      'Ward 2 ki oxygen machine mein laal batti jal rahi hai',
      [verifiedFixture]
    );
    expect(res).toEqual({ tree_id: verifiedFixture.id, confidence: 0.92 });
    expect(callLLM).toHaveBeenCalledTimes(1);
  });

  it('returns null for unmatched device ("ventilator alarm beeping")', async () => {
    vi.mocked(callLLM).mockResolvedValueOnce({
      tree_id: 'NONE',
      confidence: 0.95,
    });

    const res = await matchSymptom('ventilator alarm beeping', [verifiedFixture]);
    expect(res.tree_id).toBeNull();
  });

  it('ignores draft trees and returns null when confidence < 0.7', async () => {
    const draftTree: FaultTree = { ...verifiedFixture, status: 'draft' };
    const noMatch = await matchSymptom('red light 72%', [draftTree]);
    expect(noMatch).toEqual({ tree_id: null, confidence: 0 });

    vi.mocked(callLLM).mockResolvedValueOnce({
      tree_id: verifiedFixture.id,
      confidence: 0.65,
    });
    const lowConf = await matchSymptom('machine issue', [verifiedFixture]);
    expect(lowConf.tree_id).toBeNull();
  });
});
