import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import type { LangChip, SttEngine, SttResult } from './types';
import { CHIP_LOCALE_MAP } from './types';

export class NativeSttEngine implements SttEngine {
  name = 'Android Native Speech Recognition';
  private listening = false;
  private listenerHandle: { remove: () => Promise<void> } | null = null;

  async isAvailable(): Promise<boolean> {
    try {
      const res = await SpeechRecognition.available();
      return !!res.available;
    } catch {
      return false;
    }
  }

  async requestPermission(): Promise<boolean> {
    try {
      const check = await SpeechRecognition.checkPermissions();
      if (check.speechRecognition === 'granted') {
        return true;
      }
      const req = await SpeechRecognition.requestPermissions();
      return req.speechRecognition === 'granted';
    } catch {
      return false;
    }
  }

  async start(lang: LangChip, onResult: (r: SttResult) => void): Promise<void> {
    const hasPerm = await this.requestPermission();
    if (!hasPerm) {
      throw new Error('Microphone permission was denied.');
    }

    if (this.listening) {
      await this.stop();
    }

    const locale = CHIP_LOCALE_MAP[lang] ?? 'en-IN';

    if (this.listenerHandle) {
      await this.listenerHandle.remove();
      this.listenerHandle = null;
    }

    this.listenerHandle = await SpeechRecognition.addListener(
      'partialResults',
      (data: { matches: string[] }) => {
        const match = data.matches?.[0];
        if (match) {
          onResult({
            text: match.trim(),
            isFinal: false,
          });
        }
      }
    );

    try {
      await SpeechRecognition.start({
        language: locale,
        maxResults: 2,
        prompt: 'Speak medical symptom now...',
        partialResults: true,
        popup: false,
      });
      this.listening = true;
    } catch (err) {
      this.listening = false;
      throw err;
    }
  }

  async stop(): Promise<void> {
    if (this.listenerHandle) {
      try {
        await this.listenerHandle.remove();
      } catch {
        // Ignored
      }
      this.listenerHandle = null;
    }

    if (this.listening) {
      try {
        await SpeechRecognition.stop();
      } catch {
        // Ignored
      }
      this.listening = false;
    }
  }
}

export const nativeStt = new NativeSttEngine();
