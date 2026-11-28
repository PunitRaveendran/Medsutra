import { describe, expect, it } from 'vitest';
import { detectLangFromText } from './lang';

describe('detectLangFromText', () => {
  it('detects Hinglish spec example as hi', () => {
    expect(
      detectLangFromText('Ward 2 ki oxygen machine mein laal batti jal rahi hai')
    ).toBe('hi');
  });

  it('detects Tanglish spec example as ta', () => {
    expect(
      detectLangFromText('Ward 2 oxygen machine la red light eriyudhu, 72% kaatudhu')
    ).toBe('ta');
  });

  it('detects pure English as en', () => {
    expect(detectLangFromText('ventilator alarm beeping')).toBe('en');
  });

  it('detects mixed Devanagari + English sentence as hi', () => {
    expect(
      detectLangFromText('10 LPM मशीन में red light blink कर रही है')
    ).toBe('hi');
  });

  it('detects Marathi Devanagari when Marathi function words appear', () => {
    expect(detectLangFromText('लाल दिवा चमकत आहे पण मशीन चालत नाही')).toBe('mr');
  });

  it('returns null for empty string', () => {
    expect(detectLangFromText('')).toBeNull();
    expect(detectLangFromText('   ')).toBeNull();
  });
});
