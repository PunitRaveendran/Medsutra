export interface OfflineReplayListener {
  (used: boolean): void;
}

let offlineReplayUsed = false;
const listeners = new Set<OfflineReplayListener>();

export function markOfflineReplay(used = true): void {
  offlineReplayUsed = used;
  listeners.forEach((cb) => cb(used));
}

export function isOfflineReplayUsed(): boolean {
  return offlineReplayUsed;
}

export function subscribeOfflineReplay(cb: OfflineReplayListener): () => void {
  listeners.add(cb);
  cb(offlineReplayUsed);
  return () => {
    listeners.delete(cb);
  };
}
