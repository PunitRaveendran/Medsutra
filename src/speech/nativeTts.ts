import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { Capacitor } from '@capacitor/core';
import type { LangChip, TtsEngine } from './types';
import { CHIP_LOCALE_MAP } from './types';

export class NativeTtsEngine implements TtsEngine {
  async isAvailable(): Promise<boolean> {
    if (Capacitor.isNativePlatform()) return true;
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  async speak(text: string, lang: LangChip): Promise<void> {
    const locale = CHIP_LOCALE_MAP[lang] ?? 'en-IN';

    if (Capacitor.isNativePlatform()) {
      try {
        await TextToSpeech.speak({
          text,
          lang: locale,
          rate: 1.0,
          pitch: 1.0,
          volume: 1.0,
        });
        return;
      } catch (err) {
        console.warn('[NativeTTS] Capacitor TTS failed, falling back to Web Speech:', err);
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = locale;
      window.speechSynthesis.speak(utterance);
    }
  }

  async stop(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      try {
        await TextToSpeech.stop();
      } catch {
        // Ignored
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}

export const nativeTts = new NativeTtsEngine();
