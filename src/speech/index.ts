import { Capacitor } from '@capacitor/core';
import type { LangChip, SttEngine } from './types';
import { webStt } from './webStt';
import { nativeStt } from './nativeStt';
import { whisperStt } from './whisperStt';
import { nativeTts } from './nativeTts';

export * from './types';
export * from './webStt';
export * from './nativeStt';
export * from './whisperStt';
export * from './nativeTts';

export function selectSttEngine(
  lang: LangChip,
  isNative: boolean = Capacitor.isNativePlatform(),
  isOnline: boolean = typeof navigator !== 'undefined' ? navigator.onLine : true
): SttEngine {
  if (!isNative) {
    return webStt;
  }

  if (lang === 'hindi' || lang === 'tamil') {
    return nativeStt;
  }

  if (isOnline) {
    return whisperStt;
  }

  return nativeStt;
}

export const speechEngine = {
  selectSttEngine,
  webStt,
  nativeStt,
  whisperStt,
  tts: nativeTts,
};

export default speechEngine;
