import { describe, expect, it } from 'vitest';
import { validate } from '../engine/validate';
import { matchSymptom } from '../engine/match';
import { FaultTreeSchema } from '../schema';
import type { LangCode } from '../types';
import { SEEDED_TREES } from './seedTrees';

const ALL_UI_LANGS: LangCode[] = ['en', 'hi', 'ta', 'te', 'bn', 'mr', 'gu', 'kn', 'ml', 'pa', 'or', 'ur'];

describe('SEEDED_TREES knowledge base', () => {
  it('contains 5 valid, verified, zero-gap equipment trees across all 12 languages', () => {
    expect(SEEDED_TREES.length).toBe(5);
    const ids = new Set<string>();

    for (const tree of SEEDED_TREES) {
      const parsed = FaultTreeSchema.parse(tree);
      expect(parsed.status).toBe('verified');
      expect(ids.has(parsed.id)).toBe(false);
      ids.add(parsed.id);
      expect(validate(parsed)).toEqual([]);
      for (const code of ALL_UI_LANGS) {
        expect(parsed.nodes.every((n) => Boolean(n.i18n[code]))).toBe(true);
      }
    }
  });

  it('still deterministically matches OC-10LPM Tamil sample without colliding with other seeded trees', async () => {
    const res = await matchSymptom(
      'Ward 2 oxygen machine la red light eriyudhu, 72% kaatudhu',
      SEEDED_TREES
    );
    expect(res).toEqual({ tree_id: 'ft_oc10lpm_low_purity', confidence: 0.9 });
  });
});
