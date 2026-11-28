import type { VoiceAPI } from '../contracts';
import { listen, listenTyped, stopListening, MicPermissionError, SttUnsupportedError } from './stt';
import { recordClip, playClip, getClipDuration, listClipIds } from './clips';
import { speak, hasVoice, useVoiceCoverage } from './tts';
import { detectLangFromText } from './lang';
import { useNoiseMeter, NOISE_QUIET_DB, NOISE_LOUD_DB, classifyNoiseDb } from './noise';
import { NoiseMeter } from './components/NoiseMeter';
import { PushToTalk } from './components/PushToTalk';
import { LangPicker, LANG_NATIVE_LABELS } from './components/LangPicker';

export const voice: VoiceAPI = {
  listen,
  stopListening,
  recordClip,
  playClip,
  speak,
  hasVoice,
  detectLangFromText,
};

export {
  listen,
  listenTyped,
  stopListening,
  MicPermissionError,
  SttUnsupportedError,
  recordClip,
  playClip,
  getClipDuration,
  listClipIds,
  speak,
  hasVoice,
  useVoiceCoverage,
  detectLangFromText,
  useNoiseMeter,
  NOISE_QUIET_DB,
  NOISE_LOUD_DB,
  classifyNoiseDb,
  NoiseMeter,
  PushToTalk,
  LangPicker,
  LANG_NATIVE_LABELS,
};

export default voice;
