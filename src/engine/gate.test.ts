import { describe, expect, it } from 'vitest';
import type { ListenResult } from '../types';
import { gate, MAX_NOISE_DB, MIN_CONFIDENCE } from './gate';

const base: ListenResult = {
  transcript: 'red light blinking',
  stt_confidence: 0.92,
  lang: 'en',
  rms_db: -40,
  source: 'mic',
};

describe('gate', () => {
  it('exports the expected threshold constants', () => {
    expect(MIN_CONFIDENCE).toBe(0.75);
    expect(MAX_NOISE_DB).toBe(-25);
  });

  it('returns EMPTY when transcript is whitespace or empty', () => {
    expect(gate({ ...base, transcript: '   ' })).toEqual({ ok: false, reason: 'EMPTY' });
  });

  it('returns NOISE when rms_db > -25 and stt_confidence is null or < 0.75', () => {
    expect(gate({ ...base, rms_db: -15, stt_confidence: null })).toEqual({
      ok: false,
      reason: 'NOISE',
    });
    expect(gate({ ...base, rms_db: -15, stt_confidence: 0.5 })).toEqual({
      ok: false,
      reason: 'NOISE',
    });
  });

  it('returns LOW_CONFIDENCE when rms_db <= -25 and stt_confidence < 0.75', () => {
    expect(gate({ ...base, rms_db: -40, stt_confidence: 0.6 })).toEqual({
      ok: false,
      reason: 'LOW_CONFIDENCE',
    });
  });

  it('returns NUMBER_NEEDS_CONFIRM for mic inputs containing numbers', () => {
    expect(gate({ ...base, transcript: 'gauge is 12 PSI', source: 'mic' })).toEqual({
      ok: false,
      reason: 'NUMBER_NEEDS_CONFIRM',
      numbers: [{ value: 12, unit: 'PSI' }],
    });
  });

  it('allows typed/sample inputs with numbers without NUMBER_NEEDS_CONFIRM', () => {
    expect(gate({ ...base, transcript: 'gauge is 12 PSI', source: 'typed' })).toEqual({ ok: true });
    expect(gate({ ...base, transcript: 'gauge is 12 PSI', source: 'sample' })).toEqual({
      ok: true,
    });
  });

  it('returns ok when clean speech has null confidence and quiet room', () => {
    expect(gate({ ...base, rms_db: -38, stt_confidence: null })).toEqual({ ok: true });
  });
});
