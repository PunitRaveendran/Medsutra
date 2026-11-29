import { describe, expect, it } from 'vitest';
import { selectSttEngine } from './index';

describe('selectSttEngine Routing (Section 6.3)', () => {
  it('selects webStt when running in web browser environment (not native)', () => {
    const hindiEngine = selectSttEngine('hindi', false, true);
    expect(hindiEngine.name).toBe('Web Speech API');

    const hinglishEngine = selectSttEngine('hinglish', false, true);
    expect(hinglishEngine.name).toBe('Web Speech API');
  });

  it('selects nativeStt for Hindi and Tamil on native Android', () => {
    const hindiNative = selectSttEngine('hindi', true, true);
    expect(hindiNative.name).toBe('Android Native Speech Recognition');

    const tamilNative = selectSttEngine('tamil', true, true);
    expect(tamilNative.name).toBe('Android Native Speech Recognition');
  });

  it('selects Whisper Mobile STT for Hinglish and Tanglish when online on native Android', () => {
    const hinglishOnline = selectSttEngine('hinglish', true, true);
    expect(hinglishOnline.name).toBe('Whisper Mobile STT');

    const tanglishOnline = selectSttEngine('tanglish', true, true);
    expect(tanglishOnline.name).toBe('Whisper Mobile STT');
  });

  it('falls back to nativeStt for Hinglish when offline on native Android', () => {
    const hinglishOffline = selectSttEngine('hinglish', true, false);
    expect(hinglishOffline.name).toBe('Android Native Speech Recognition');
  });
});
