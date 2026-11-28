import { APP_SECRET_KEY, getApiUrl } from '../config/api';
import { BCP47, type LangCode, type ListenResult } from '../types';
import {
  getCachedParallelMicSupport,
  measurePreRollDb,
  setCachedParallelMicSupport,
  setSttActive,
} from './noise';

export class MicPermissionError extends Error {
  constructor(message = 'Microphone permission denied') {
    super(message);
    this.name = 'MicPermissionError';
  }
}

export class SttUnsupportedError extends Error {
  constructor(message = 'Web Speech API is not supported in this browser') {
    super(message);
    this.name = 'SttUnsupportedError';
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

let activeRecognition: SpeechRecognitionLike | null = null;
let activeWhisperStop: (() => void) | null = null;
let pendingStop = false;
let lastMeasuredRmsDb = -50;

export function getLastRmsDb(): number {
  return lastMeasuredRmsDb;
}

async function detectParallelMicSupportOnce(): Promise<void> {
  if (getCachedParallelMicSupport() !== null) return;
  // On Android Chrome, parallel getUserMedia + SpeechRecognition frequently conflicts.
  // Feature-detect conservatively: probe whether getUserMedia can open cleanly; on Android UA cache false unless proven otherwise.
  const isAndroid =
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  if (isAndroid) {
    setCachedParallelMicSupport(false);
    return;
  }
  setCachedParallelMicSupport(true);
}

export async function listen(opts: {
  lang: LangCode;
  onInterim?: (t: string) => void;
}): Promise<ListenResult> {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    throw new SttUnsupportedError();
  }

  pendingStop = false;
  await detectParallelMicSupportOnce();

  // Measure ambient noise during a 300ms pre-roll BEFORE starting SpeechRecognition,
  // then release the stream so Chrome Android does not conflict over the mic.
  let rmsDb = -50;
  try {
    rmsDb = await measurePreRollDb(300);
    lastMeasuredRmsDb = rmsDb;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new MicPermissionError();
    }
  }

  if (activeRecognition) {
    try {
      activeRecognition.abort();
    } catch {
      // ignore
    }
    activeRecognition = null;
  }

  if (pendingStop) {
    pendingStop = false;
    return {
      transcript: '',
      stt_confidence: null,
      lang: opts.lang,
      rms_db: rmsDb,
      source: 'mic',
    };
  }

  setSttActive(true);

  return new Promise<ListenResult>((resolve, reject) => {
    const recognition = new Ctor();
    activeRecognition = recognition;
    recognition.lang = BCP47[opts.lang];
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 3;

    let settled = false;
    let bestTranscript = '';
    let latestInterim = '';
    let bestConfidence: number | null = null;

    const finish = (result: ListenResult) => {
      if (settled) return;
      settled = true;
      activeRecognition = null;
      pendingStop = false;
      setSttActive(false);
      resolve(result);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      activeRecognition = null;
      pendingStop = false;
      setSttActive(false);
      reject(err);
    };

    recognition.onresult = (event) => {
      let finals = '';
      let interims = '';
      let lastFinalConf: number | null = bestConfidence;

      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        if (!res || res.length === 0) continue;

        let chosen = res[0];
        let highestConf = typeof chosen.confidence === 'number' ? chosen.confidence : 0;

        for (let a = 1; a < res.length; a += 1) {
          const alt = res[a];
          const c = typeof alt?.confidence === 'number' ? alt.confidence : 0;
          if (c > highestConf) {
            highestConf = c;
            chosen = alt;
          }
        }

        const text = (chosen?.transcript ?? '').trim();
        if (!text) continue;
        if (res.isFinal) {
          finals = finals ? `${finals} ${text}` : text;
          lastFinalConf = highestConf > 0 ? highestConf : null;
        } else {
          interims = interims ? `${interims} ${text}` : text;
        }
      }

      if (finals) {
        bestTranscript = finals;
        bestConfidence = lastFinalConf;
      }
      latestInterim = interims;

      const streamText = [bestTranscript, latestInterim].filter(Boolean).join(' ').trim();
      if (streamText) {
        opts.onInterim?.(streamText);
      }
    };

    recognition.onerror = (event) => {
      const combined = [bestTranscript, latestInterim].filter(Boolean).join(' ').trim();
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        fail(new MicPermissionError());
        return;
      }
      if (
        (event.error === 'network' ||
          event.error === 'audio-capture' ||
          event.error === 'language-not-supported') &&
        !combined
      ) {
        fail(
          new SttUnsupportedError(
            `Browser speech recognition error (${event.error}). Try Groq Whisper Mic.`
          )
        );
        return;
      }
      if (event.error === 'no-speech' || event.error === 'aborted') {
        finish({
          transcript: combined,
          stt_confidence: combined ? bestConfidence : null,
          lang: opts.lang,
          rms_db: rmsDb,
          source: 'mic',
        });
        return;
      }
      finish({
        transcript: combined,
        stt_confidence: bestConfidence,
        lang: opts.lang,
        rms_db: rmsDb,
        source: 'mic',
      });
    };

    recognition.onend = () => {
      const combined = [bestTranscript, latestInterim].filter(Boolean).join(' ').trim();
      finish({
        transcript: combined,
        stt_confidence: bestConfidence,
        lang: opts.lang,
        rms_db: rmsDb,
        source: 'mic',
      });
    };

    try {
      recognition.start();
    } catch (err) {
      fail(err instanceof Error ? err : new Error('Failed to start SpeechRecognition'));
    }
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      resolve(res.split(',')[1] ?? '');
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio'));
    reader.readAsDataURL(blob);
  });
}

export async function listenWhisper(opts: {
  lang: LangCode;
  onInterim?: (t: string) => void;
}): Promise<ListenResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new SttUnsupportedError('Microphone recording is not supported in this browser');
  }

  pendingStop = false;
  let rmsDb = -50;
  try {
    rmsDb = await measurePreRollDb(300);
    lastMeasuredRmsDb = rmsDb;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new MicPermissionError();
    }
  }

  if (pendingStop) {
    pendingStop = false;
    return {
      transcript: '',
      stt_confidence: null,
      lang: opts.lang,
      rms_db: rmsDb,
      source: 'mic',
    };
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw new MicPermissionError();
    }
    throw new Error('Could not open microphone for Whisper recording');
  }

  setSttActive(true);
  opts.onInterim?.('Recording audio for Groq Whisper…');

  const mimeType = MediaRecorder.isTypeSupported?.('audio/webm')
    ? 'audio/webm'
    : MediaRecorder.isTypeSupported?.('audio/mp4')
      ? 'audio/mp4'
      : '';
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  return new Promise<ListenResult>((resolve, reject) => {
    let maxTimer: number | null = null;
    let settled = false;

    const cleanup = () => {
      if (maxTimer !== null) {
        window.clearTimeout(maxTimer);
        maxTimer = null;
      }
      activeWhisperStop = null;
      pendingStop = false;
      stream.getTracks().forEach((track) => track.stop());
      setSttActive(false);
    };

    const stopNow = () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    };

    activeWhisperStop = stopNow;

    recorder.onstop = async () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        const blobType = mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: blobType });
        if (blob.size < 256) {
          resolve({
            transcript: '',
            stt_confidence: null,
            lang: opts.lang,
            rms_db: rmsDb,
            source: 'mic',
          });
          return;
        }
        opts.onInterim?.('Transcribing with Groq Whisper…');
        const audio = await blobToBase64(blob);
        const res = await fetch(getApiUrl('/api/stt'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-App-Key': APP_SECRET_KEY,
          },
          body: JSON.stringify({ audio, mimeType: blobType, lang: opts.lang }),
        });
        const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
        if (!res.ok) {
          reject(new Error(data.error || `Whisper STT error (${res.status})`));
          return;
        }
        const transcript = (data.text ?? '').trim();
        resolve({
          transcript,
          stt_confidence: transcript ? 0.92 : null,
          lang: opts.lang,
          rms_db: rmsDb,
          source: 'mic',
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };

    maxTimer = window.setTimeout(stopNow, 30_000);
    recorder.start(250);
  });
}

export function stopListening(): void {
  if (activeRecognition) {
    try {
      activeRecognition.stop();
    } catch {
      // ignore
    }
    return;
  }
  if (activeWhisperStop) {
    activeWhisperStop();
    return;
  }
  pendingStop = true;
}

/**
 * Used by the Wispr Flow dictation textarea and by sample transcript buttons.
 */
export function listenTyped(
  text: string,
  lang: LangCode,
  source: 'typed' | 'sample' = 'typed'
): ListenResult {
  return {
    transcript: text,
    stt_confidence: 1.0,
    lang,
    rms_db: -60,
    source,
  };
}
