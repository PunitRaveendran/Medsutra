import { describe, expect, it } from 'vitest';
import { extractNumbers } from './numbers';

describe('extractNumbers', () => {
  it('extracts "below 20 PSI"', () => {
    expect(extractNumbers('below 20 PSI')).toEqual([{ value: 20, unit: 'PSI' }]);
  });

  it('extracts Hindi Devanagari word "बीस psi"', () => {
    expect(extractNumbers('बीस psi')).toEqual([{ value: 20, unit: 'PSI' }]);
  });

  it('extracts "72% kaatudhu"', () => {
    expect(extractNumbers('72% kaatudhu')).toEqual([{ value: 72, unit: '%' }]);
  });

  it('extracts English number word "twelve psi"', () => {
    expect(extractNumbers('twelve psi')).toEqual([{ value: 12, unit: 'PSI' }]);
  });

  it('extracts "15 minute baad"', () => {
    expect(extractNumbers('15 minute baad')).toEqual([{ value: 15, unit: 'min' }]);
  });

  it('normalises Devanagari and Tamil digits and Hindi romanised words', () => {
    expect(extractNumbers('२० psi aur दस lpm')).toEqual([
      { value: 20, unit: 'PSI' },
      { value: 10, unit: 'LPM' },
    ]);
    expect(extractNumbers('bees volt ya pachaas pratishat')).toEqual([
      { value: 20, unit: 'V' },
      { value: 50, unit: '%' },
    ]);
  });
});
