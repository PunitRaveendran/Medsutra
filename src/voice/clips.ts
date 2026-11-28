import { get, keys, set } from 'idb-keyval';

const CLIP_PREFIX = 'clip:';
const CLIP_META_PREFIX = 'clipmeta:';

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

/**
 * Integration rule: in Capture mode, the BME's answer is first transcribed via
 * listen(), then the UI calls recordClip() for a separate 4s "say it for the nurse" clip.
 * Do NOT record and recognise at the same time — Android Chrome conflicts over the mic.
 */
export async function recordClip(maxMs = 4000): Promise<{ clip_id: string }> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function' ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new Error('Audio recording is not supported in this browser');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickSupportedMimeType();
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];
  const startedAt = Date.now();

  return new Promise<{ clip_id: string }>((resolve, reject) => {
    let timeoutId: number | null = null;

    const cleanupStream = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      stream.getTracks().forEach((t) => t.stop());
    };

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      cleanupStream();
      reject(new Error('MediaRecorder error while recording clip'));
    };

    recorder.onstop = async () => {
      cleanupStream();
      const durationMs = Math.min(maxMs, Math.max(100, Date.now() - startedAt));
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
      const clipId = `${CLIP_PREFIX}${generateUuid()}`;
      await set(clipId, blob);
      await set(`${CLIP_META_PREFIX}${clipId}`, { durationMs });
      resolve({ clip_id: clipId });
    };

    recorder.start(200);
    timeoutId = window.setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }, maxMs);
  });
}

export async function playClip(clip_id: string): Promise<void> {
  const blob = await get<Blob>(clip_id);
  if (!blob) {
    throw new Error(`Audio clip not found: ${clip_id}`);
  }
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);

  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      URL.revokeObjectURL(url);
    };
    audio.onended = () => {
      cleanup();
      resolve();
    };
    audio.onerror = () => {
      cleanup();
      reject(new Error(`Failed to play audio clip: ${clip_id}`));
    };
    audio.play().catch((err) => {
      cleanup();
      reject(err);
    });
  });
}

export async function getClipDuration(clip_id: string): Promise<number> {
  const meta = await get<{ durationMs: number }>(`${CLIP_META_PREFIX}${clip_id}`);
  if (meta && typeof meta.durationMs === 'number') {
    return Math.round((meta.durationMs / 1000) * 10) / 10;
  }
  return 4;
}

export async function listClipIds(): Promise<string[]> {
  const allKeys = await keys();
  return allKeys
    .filter((k): k is string => typeof k === 'string' && k.startsWith(CLIP_PREFIX));
}
