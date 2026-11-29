import { describe, expect, it } from 'vitest';
import { CHIP_LOCALE_MAP, type LangChip } from './types';

describe('Language chip to BCP-47 locale mapping', () => {
  it('maps Hindi to hi-IN', () => {
    expect(CHIP_LOCALE_MAP['hindi']).toBe('hi-IN');
  });

  it('maps Tamil to ta-IN', () => {
    expect(CHIP_LOCALE_MAP['tamil']).toBe('ta-IN');
  });

  it('maps Hinglish to en-IN with code-mix handling', () => {
    expect(CHIP_LOCALE_MAP['hinglish']).toBe('en-IN');
  });

  it('maps Tanglish to en-IN with code-mix handling', () => {
    expect(CHIP_LOCALE_MAP['tanglish']).toBe('en-IN');
  });

  it('covers all 4 required chips from the wireframe', () => {
    const requiredChips: LangChip[] = ['hindi', 'hinglish', 'tamil', 'tanglish'];
    for (const chip of requiredChips) {
      expect(CHIP_LOCALE_MAP[chip]).toBeDefined();
      expect(typeof CHIP_LOCALE_MAP[chip]).toBe('string');
    }
  });
});
