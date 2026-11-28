import type { EngineAPI } from '../contracts';
import { compileTranscript, NumberFidelityError } from './compile';
import { gapToQuestion, applyAnswer } from './gaps';
import { gate, MAX_NOISE_DB, MIN_CONFIDENCE } from './gate';
import { callLLM, LLMUnavailableError } from './llm';
import { matchSymptom } from './match';
import { extractNumbers, normaliseIndicDigits } from './numbers';
import {
  isOfflineReplayUsed,
  markOfflineReplay,
  subscribeOfflineReplay,
} from './offline';
import { buildTicket, ticketToText } from './ticket';
import { validate } from './validate';
import { DEFAULT_VERIFY_LANGS, NotValidError, verifyTree } from './verify';

export const engine: EngineAPI = {
  compileTranscript,
  validate,
  gapToQuestion,
  applyAnswer,
  verifyTree,
  matchSymptom,
  extractNumbers,
  gate,
  buildTicket,
};

export {
  compileTranscript,
  NumberFidelityError,
  validate,
  gapToQuestion,
  applyAnswer,
  verifyTree,
  NotValidError,
  DEFAULT_VERIFY_LANGS,
  matchSymptom,
  extractNumbers,
  normaliseIndicDigits,
  gate,
  MAX_NOISE_DB,
  MIN_CONFIDENCE,
  buildTicket,
  ticketToText,
  callLLM,
  LLMUnavailableError,
  isOfflineReplayUsed,
  markOfflineReplay,
  subscribeOfflineReplay,
};

export default engine;
