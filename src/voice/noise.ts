import { useEffect, useRef, useState } from 'react';

export const NOISE_QUIET_DB = -45;
export const NOISE_LOUD_DB = -25;

export type NoiseLevel = 'quiet' | 'moderate' | 'loud';

export interface NoiseReading {
  db: number;
  level: NoiseLevel;
}

const PARALLEL_MIC_STORAGE_KEY = 'medsutra.parallel_mic_ok';

let sttActive = false;
const sttListeners = new Set<(active: boolean) => void>();

export function setSttActive(active: boolean): void {
  sttActive = active;
  sttListeners.forEach((cb) => cb(active));
}

export function getCachedParallelMicSupport(): boolean | null {
  try {
    const val = sessionStorage.getItem(PARALLEL_MIC_STORAGE_KEY);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function setCachedParallelMicSupport(ok: boolean): void {
  try {
    sessionStorage.setItem(PARALLEL_MIC_STORAGE_KEY, ok ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function classifyNoiseDb(db: number): NoiseLevel {
  if (db > NOISE_LOUD_DB) return 'loud';
  if (db < NOISE_QUIET_DB) return 'quiet';
  return 'moderate';
}

function computeRmsDbFromTimeDomain(data: Uint8Array): number {
  let sumSq = 0;
  for (let i = 0; i < data.length; i += 1) {
    const centered = (data[i] - 128) / 128;
    sumSq += centered * centered;
  }
  const rms = Math.sqrt(sumSq / data.length);
  if (rms <= 1e-6) return -60;
  const db = 20 * Math.log10(rms);
  return Math.max(-60, Math.min(0, Math.round(db * 10) / 10));
}

/**
 * Measures ambient RMS dBFS during a short pre-roll BEFORE starting SpeechRecognition,
 * then releases the MediaStream so Android Chrome does not drop SpeechRecognition.
 */
export async function measurePreRollDb(durationMs = 300): Promise<number> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    return -50;
  }

  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return -50;
    ctx = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);

    const buf = new Uint8Array(analyser.fftSize);
    const samples: number[] = [];
    const start = Date.now();
    while (Date.now() - start < durationMs) {
      analyser.getByteTimeDomainData(buf);
      samples.push(computeRmsDbFromTimeDomain(buf));
      await new Promise((r) => setTimeout(r, 60));
    }
    if (samples.length === 0) return -50;
    const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
    return Math.round(avg * 10) / 10;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      throw err;
    }
    return -50;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    if (ctx && ctx.state !== 'closed') {
      await ctx.close().catch(() => {});
    }
  }
}

export function useNoiseMeter(enabled = true): NoiseReading {
  const [reading, setReading] = useState<NoiseReading>({ db: -55, level: 'quiet' });
  const [pausedForStt, setPausedForStt] = useState<boolean>(sttActive);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const listener = (active: boolean) => setPausedForStt(active);
    sttListeners.add(listener);
    return () => {
      sttListeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    const allowDuringStt = getCachedParallelMicSupport() === true;
    if (!enabled || (pausedForStt && !allowDuringStt)) {
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const buf = new Uint8Array(analyser.fftSize);
        timerRef.current = window.setInterval(() => {
          analyser.getByteTimeDomainData(buf);
          const db = computeRmsDbFromTimeDomain(buf);
          setReading({ db, level: classifyNoiseDb(db) });
        }, 100);
      } catch {
        // Silently stay at quiet reading if mic permission not yet granted
      }
    })();

    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    };
  }, [enabled, pausedForStt]);

  return reading;
}

export function getActiveBarsCount(db: number): number {
  if (db < -52) return 1;
  if (db < NOISE_QUIET_DB) return 2;
  if (db < -35) return 3;
  if (db <= NOISE_LOUD_DB) return 4;
  return 5;
}
