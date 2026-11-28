import { useEffect, useState } from 'react';
import { BCP47, type LangCode } from '../types';

const ALL_LANGS: LangCode[] = ['en', 'hi', 'ta', 'te', 'bn', 'mr', 'gu', 'kn', 'ml', 'pa', 'or', 'ur'];

let cachedVoices: SpeechSynthesisVoice[] = [];
const voiceListeners = new Set<() => void>();

function refreshVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    refreshVoices();
    voiceListeners.forEach((cb) => cb());
  });
}

function selectVoiceForLang(lang: LangCode): SpeechSynthesisVoice | null {
  const voices = refreshVoices();
  const targetPrefix = BCP47[lang].toLowerCase();
  const exactPrefixMatches = voices.filter((v) =>
    v.lang.toLowerCase().startsWith(targetPrefix)
  );
  const baseLangMatches =
    exactPrefixMatches.length > 0
      ? exactPrefixMatches
      : voices.filter((v) => v.lang.toLowerCase().split('-')[0] === lang);

  if (baseLangMatches.length === 0) return null;

  const googleVoice = baseLangMatches.find((v) =>
    v.name.toLowerCase().includes('google')
  );
  return googleVoice ?? baseLangMatches[0];
}

export function hasVoice(lang: LangCode): boolean {
  return selectVoiceForLang(lang) !== null;
}

function splitIntoChunks(text: string, maxLen = 180): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const sentences = trimmed
    .split(/(?<=[।.?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let i = 0; i < sentence.length; i += maxLen) {
        chunks.push(sentence.slice(i, i + maxLen));
      }
      continue;
    }

    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maxLen) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export async function speak(
  text: string,
  lang: LangCode
): Promise<{ spoken: boolean; reason?: string }> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { spoken: false, reason: 'NO_VOICE' };
  }

  const voice = selectVoiceForLang(lang);
  if (!voice) {
    return { spoken: false, reason: 'NO_VOICE' };
  }

  const chunks = splitIntoChunks(text, 180);
  if (chunks.length === 0) {
    return { spoken: true };
  }

  window.speechSynthesis.cancel();

  for (const chunk of chunks) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        resolve();
      };
      const fallbackTimer = window.setTimeout(done, Math.max(4000, chunk.length * 90));
      const utter = new SpeechSynthesisUtterance(chunk);
      utter.voice = voice;
      utter.lang = voice.lang || BCP47[lang];
      utter.rate = 0.95;
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
    });
  }

  return { spoken: true };
}

export function useVoiceCoverage(): Record<LangCode, boolean> {
  const compute = (): Record<LangCode, boolean> => {
    const out = {} as Record<LangCode, boolean>;
    for (const l of ALL_LANGS) {
      out[l] = hasVoice(l);
    }
    return out;
  };

  const [coverage, setCoverage] = useState<Record<LangCode, boolean>>(compute);

  useEffect(() => {
    const update = () => setCoverage(compute());
    voiceListeners.add(update);
    update();
    return () => {
      voiceListeners.delete(update);
    };
  }, []);

  return coverage;
}
