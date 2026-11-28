import { describe, expect, it } from 'vitest';
import fixture from './o2_low_purity.json';
import { FaultTreeSchema } from '../schema';

describe('o2_low_purity fixture', () => {
  it('parses cleanly against FaultTreeSchema', () => {
    const parsed = FaultTreeSchema.parse(fixture);
    expect(parsed.device_id).toBe('OC-10LPM');
    expect(parsed.status).toBe('verified');
    expect(parsed.nodes.length).toBe(7);
  });
});
