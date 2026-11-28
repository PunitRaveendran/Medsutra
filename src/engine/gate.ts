import type { GateResult, ListenResult } from '../types';
import { extractNumbers } from './numbers';

export const MIN_CONFIDENCE = 0.75;
export const MAX_NOISE_DB = -25;

export function gate(r: ListenResult): GateResult {
  if (!r.transcript.trim()) {
    return { ok: false, reason: 'EMPTY' };
  }

  if (
    r.rms_db > MAX_NOISE_DB &&
    (r.stt_confidence === null || r.stt_confidence < MIN_CONFIDENCE)
  ) {
    return { ok: false, reason: 'NOISE' };
  }

  if (r.stt_confidence !== null && r.stt_confidence < MIN_CONFIDENCE) {
    return { ok: false, reason: 'LOW_CONFIDENCE' };
  }

  if (r.source === 'mic') {
    const numbers = extractNumbers(r.transcript);
    if (numbers.length > 0) {
      return { ok: false, reason: 'NUMBER_NEEDS_CONFIRM', numbers };
    }
  }

  return { ok: true };
}
