export type LangChip = 'hindi' | 'hinglish' | 'tamil' | 'tanglish';

export interface SttResult {
  text: string;
  isFinal: boolean;
  confidence?: number;
}

export interface SttEngine {
  name: string;
  isAvailable(): Promise<boolean>;
  requestPermission(): Promise<boolean>;
  start(lang: LangChip, onResult: (r: SttResult) => void): Promise<void>;
  stop(): Promise<void>;
}

export interface TtsEngine {
  isAvailable(): Promise<boolean>;
  speak(text: string, lang: LangChip): Promise<void>;
  stop(): Promise<void>;
}

export const CHIP_LOCALE_MAP: Record<LangChip, string> = {
  hindi: 'hi-IN',
  tamil: 'ta-IN',
  hinglish: 'en-IN',
  tanglish: 'en-IN',
};

export const CHIP_LABELS: Record<LangChip, { label: string; scriptLabel: string }> = {
  hindi: { label: 'Hindi', scriptLabel: 'हिन्दी' },
  hinglish: { label: 'Hinglish', scriptLabel: 'Hinglish' },
  tamil: { label: 'Tamil', scriptLabel: 'தமிழ்' },
  tanglish: { label: 'Tanglish', scriptLabel: 'Tanglish' },
};
