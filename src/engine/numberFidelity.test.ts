import { describe, expect, it } from 'vitest';
import { checkNumberFidelity, NumberFidelityError } from './compile';
import type { FaultTree } from '../types';

describe('numberFidelity safety verification', () => {
  const baseTree: FaultTree = {
    id: 'o2_conc_01',
    device_id: 'o2_conc',
    device_name: 'Oxygen Concentrator',
    symptom_ids: ['sym_01'],
    synonyms: ['o2 machine'],
    root: 'sym_01',
    status: 'draft',
    updated_at: new Date().toISOString(),
    nodes: [
      {
        id: 'sym_01',
        type: 'Symptom',
        canonical_prompt: 'Pressure below 20 PSI',
        threshold: { value: 20, unit: 'PSI', op: '<' },
        i18n: {},
        status: 'draft',
      },
    ],
  };

  it('passes when tree numbers exist in spoken English transcript', () => {
    expect(() => {
      checkNumberFidelity(baseTree, 'check if gauge drops below 20 PSI', null);
    }).not.toThrow();
  });

  it('passes when tree numbers exist in Indic Devanagari numerals (२०)', () => {
    expect(() => {
      checkNumberFidelity(baseTree, 'agar pressure २० psi se kam ho', null);
    }).not.toThrow();
  });

  it('passes when tree numbers exist in Indic words ("बीस psi")', () => {
    expect(() => {
      checkNumberFidelity(baseTree, 'agar pressure बीस psi se kam ho', null);
    }).not.toThrow();
  });

  it('rejects hallucinated/invented numbers not spoken in transcript', () => {
    const invalidTree: FaultTree = {
      ...baseTree,
      nodes: [
        {
          id: 'sym_01',
          type: 'Symptom',
          canonical_prompt: 'Pressure below 55 PSI',
          threshold: { value: 55, unit: 'PSI', op: '<' },
          i18n: {},
          status: 'draft',
        },
      ],
    };

    expect(() => {
      checkNumberFidelity(invalidTree, 'check if gauge drops below 20 PSI', null);
    }).toThrow(NumberFidelityError);
  });
});
