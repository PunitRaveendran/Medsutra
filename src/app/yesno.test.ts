import { describe, expect, it } from 'vitest';
import { classifyYesNoDone } from './yesno';

describe('classifyYesNoDone', () => {
  it('recognises multilingual YES words', () => {
    expect(classifyYesNoDone('yes')).toBe('YES');
    expect(classifyYesNoDone('haan ji')).toBe('YES');
    expect(classifyYesNoDone('aamaa')).toBe('YES');
    expect(classifyYesNoDone('avunu')).toBe('YES');
  });

  it('recognises multilingual NO words', () => {
    expect(classifyYesNoDone('no')).toBe('NO');
    expect(classifyYesNoDone('nahi')).toBe('NO');
    expect(classifyYesNoDone('illa')).toBe('NO');
    expect(classifyYesNoDone('ledu')).toBe('NO');
  });

  it('recognises multilingual DONE words', () => {
    expect(classifyYesNoDone('done')).toBe('DONE');
    expect(classifyYesNoDone('ho gaya')).toBe('DONE');
    expect(classifyYesNoDone('mudinjiruchu')).toBe('DONE');
  });

  it('returns null when ambiguous or unknown', () => {
    expect(classifyYesNoDone('yes no')).toBeNull();
    expect(classifyYesNoDone('maybe later')).toBeNull();
    expect(classifyYesNoDone('')).toBeNull();
  });
});
