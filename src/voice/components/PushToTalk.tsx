import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { t } from '../../app/strings';
import type { LangCode, ListenResult } from '../../types';
import {
  listen,
  listenTyped,
  listenWhisper,
  stopListening,
  SttUnsupportedError,
} from '../stt';
import { NoiseMeter } from './NoiseMeter';

export interface PushToTalkProps {
  lang: LangCode;
  onResult: (result: ListenResult) => void;
  onError?: (error: Error) => void;
  label?: string;
  disabled?: boolean;
  compact?: boolean;
}

export function PushToTalk({
  lang,
  onResult,
  onError,
  label = 'Hold to speak',
  disabled = false,
  compact = false,
}: PushToTalkProps) {
  const [holding, setHolding] = useState(false);
  const [tapSticky, setTapSticky] = useState(false);
  const [interim, setInterim] = useState('');
  const [micEngine, setMicEngine] = useState<'browser' | 'whisper'>('whisper');
  const [engineNotice, setEngineNotice] = useState<string | null>(null);
  const [typeMode, setTypeMode] = useState(true);
  const [typedText, setTypedText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const listeningRef = useRef(false);
  const tapStickyRef = useRef(false);
  const pointerDownAtRef = useRef(0);

  useEffect(() => {
    if (typeMode) {
      textareaRef.current?.focus({ preventScroll: true });
    }
  }, [typeMode]);

  const startHold = async (engineOverride?: 'browser' | 'whisper') => {
    if (disabled || listeningRef.current) return;
    const engine = engineOverride ?? micEngine;
    listeningRef.current = true;
    tapStickyRef.current = false;
    setTapSticky(false);
    setHolding(true);
    setInterim('');
    setEngineNotice(null);

    try {
      const fn = engine === 'whisper' ? listenWhisper : listen;
      const res = await fn({
        lang,
        onInterim: (text) => setInterim(text),
      });
      onResult(res);
    } catch (err) {
      if (engine === 'browser' && err instanceof SttUnsupportedError) {
        setMicEngine('whisper');
        setEngineNotice(
          'Browser speech unavailable here—switched to Groq Whisper Mic. Tap or hold again to record.'
        );
      } else {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      listeningRef.current = false;
      tapStickyRef.current = false;
      setTapSticky(false);
      setHolding(false);
    }
  };

  const endHold = () => {
    if (!listeningRef.current) return;
    stopListening();
    tapStickyRef.current = false;
    setTapSticky(false);
    setHolding(false);
  };

  const handleMicPointerDown = () => {
    if (disabled) return;
    if (listeningRef.current) {
      endHold();
      return;
    }
    pointerDownAtRef.current = Date.now();
    void startHold();
  };

  const handleMicPointerUp = () => {
    if (!listeningRef.current) return;
    const heldMs = Date.now() - pointerDownAtRef.current;
    if (heldMs >= 280) {
      endHold();
    } else {
      tapStickyRef.current = true;
      setTapSticky(true);
    }
  };

  const handleSendTyped = () => {
    const trimmed = typedText.trim();
    if (!trimmed) return;
    const res = listenTyped(trimmed, lang, 'typed');
    setTypedText('');
    onResult(res);
  };

  if (compact) {
    return (
      <div className="w-full space-y-2">
        {!typeMode ? (
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onPointerDown={handleMicPointerDown}
                onPointerUp={handleMicPointerUp}
                onPointerCancel={endHold}
                className={clsx(
                  'flex-1 min-h-[56px] px-4 py-2 rounded-2xl font-bold text-[16px] text-white inline-flex items-center justify-center gap-2.5 select-none touch-none shadow-sm transition-all whitespace-nowrap',
                  holding
                    ? 'bg-teal-800 ring-4 ring-teal-300 scale-[0.99]'
                    : 'bg-teal-600 hover:bg-teal-700',
                  disabled && 'opacity-50 cursor-not-allowed'
                )}
                aria-label={label}
              >
                <svg
                  className="w-5 h-5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
                  />
                </svg>
                <span>
                  {holding
                    ? tapSticky
                      ? 'Listening… tap to stop'
                      : t('MIC_LISTENING', lang)
                    : interim
                      ? `“${interim}”`
                      : label}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTypeMode(true)}
                aria-label="Type / Wispr Flow"
                className="min-h-[56px] px-4 py-2 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-[16px] font-bold text-slate-800 whitespace-nowrap"
              >
                {t('TYPE_WISPR', lang)}
              </button>
            </div>
            {engineNotice && (
              <p className="text-[16px] text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 font-semibold">
                {engineNotice}
              </p>
            )}
          </div>
        ) : (
          <div className="w-full flex flex-col gap-2.5 bg-slate-50 border border-slate-300 rounded-2xl p-3">
            <textarea
              id="wispr-flow-input"
              ref={textareaRef}
              rows={2}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleSendTyped();
                }
              }}
              placeholder={t('WISPR_PLACEHOLDER', lang)}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-[18px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTypeMode(false)}
                aria-label="Use Mic"
                className="min-h-[56px] rounded-xl border border-slate-300 bg-white text-slate-800 font-bold"
              >
                {t('USE_MIC', lang)}
              </button>
              <button
                type="button"
                disabled={disabled || !typedText.trim()}
                onClick={handleSendTyped}
                aria-label="Send"
                className="min-h-[56px] rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-extrabold"
              >
                {t('SEND_BTN', lang)}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 w-full">
      {!typeMode ? (
        <div className="w-full rounded-2xl bg-gradient-to-b from-slate-50 to-teal-50/40 border border-slate-200/90 p-5 flex flex-col items-center gap-4">
          <div className="min-h-[38px] flex items-center justify-center text-center text-[16px] px-2">
            {interim ? (
              <span className="italic bg-white border border-teal-200 text-slate-900 px-4 py-1.5 rounded-2xl inline-block shadow-sm">
                “{interim}”
              </span>
            ) : (
              <span
                className={clsx(
                  'px-4 py-1 rounded-full font-semibold text-[16px] transition-colors',
                  holding
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-slate-200'
                )}
              >
                {holding
                  ? tapSticky
                    ? 'Listening… tap to stop'
                    : t('MIC_LISTENING', lang)
                  : label}
              </span>
            )}
          </div>

          <div className="relative flex items-center justify-center py-3">
            <span
              className={clsx(
                'absolute w-36 h-36 rounded-full border transition-all duration-300 pointer-events-none',
                holding ? 'border-teal-400 scale-105 opacity-100' : 'border-teal-200/70 opacity-80'
              )}
              aria-hidden="true"
            />
            {holding && (
              <span
                className="absolute w-32 h-32 rounded-full bg-teal-400/35 animate-mic-ripple pointer-events-none"
                aria-hidden="true"
              />
            )}

            <button
              type="button"
              disabled={disabled}
              onPointerDown={handleMicPointerDown}
              onPointerUp={handleMicPointerUp}
              onPointerCancel={endHold}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  void startHold();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  endHold();
                }
              }}
              className={clsx(
                'relative z-10 w-28 h-28 min-w-[96px] min-h-[96px] rounded-full flex flex-col items-center justify-center text-white font-extrabold select-none touch-none transition-all duration-150',
                holding
                  ? 'bg-gradient-to-br from-teal-700 to-teal-900 scale-95 ring-4 ring-teal-300 shadow-[0_0_28px_rgba(13,148,136,0.45)]'
                  : 'bg-gradient-to-br from-teal-500 to-teal-700 hover:from-teal-600 hover:to-teal-800 active:scale-95 ring-4 ring-white shadow-[0_12px_28px_-6px_rgba(13,148,136,0.5)]',
                disabled && 'opacity-50 cursor-not-allowed'
              )}
              aria-label={label}
            >
              <svg
                className="w-9 h-9 mb-0.5"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
                />
              </svg>
              <span className="text-[16px] leading-tight px-2 text-center">
                {holding ? (tapSticky ? 'Stop' : 'Release') : t('MIC_HOLD', lang)}
              </span>
            </button>
          </div>

          {engineNotice && (
            <p className="text-[16px] text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 font-semibold text-center">
              {engineNotice}
            </p>
          )}

          <NoiseMeter enabled={!disabled} />
        </div>
      ) : (
        <div className="w-full flex flex-col gap-3 bg-slate-50 border-2 border-teal-500/40 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label
              className="text-[16px] font-extrabold text-slate-900 flex items-center gap-2"
              htmlFor="wispr-flow-input"
            >
              <svg
                className="w-5 h-5 text-teal-700 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
                />
              </svg>
              <span>{t('TYPE_WISPR', lang)}</span>
            </label>
            <span className="px-3 py-0.5 rounded-full bg-teal-600 text-white text-[16px] font-bold">
              Wispr Flow Primary
            </span>
          </div>
          <textarea
            id="wispr-flow-input"
            ref={textareaRef}
            rows={3}
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSendTyped();
              }
            }}
            placeholder={t('WISPR_PLACEHOLDER', lang)}
            className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-[18px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 shadow-inner"
          />
          <button
            type="button"
            disabled={disabled || !typedText.trim()}
            onClick={handleSendTyped}
            aria-label="Send"
            className="min-h-[56px] w-full rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-extrabold px-4 py-2.5 shadow-sm transition-colors"
          >
            {t('SEND_BTN', lang)}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {!typeMode && (
          <button
            type="button"
            disabled={holding}
            onClick={() => {
              const next = micEngine === 'browser' ? 'whisper' : 'browser';
              setMicEngine(next);
              setEngineNotice(null);
            }}
            className={clsx(
              'min-h-[56px] px-4 py-2.5 rounded-xl border text-[16px] font-bold shadow-sm transition-colors inline-flex items-center gap-2',
              micEngine === 'whisper'
                ? 'bg-teal-50 border-teal-400 text-teal-900'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100',
              holding && 'opacity-50 cursor-not-allowed'
            )}
          >
            <span
              className={clsx(
                'w-2.5 h-2.5 rounded-full',
                micEngine === 'whisper' ? 'bg-teal-600' : 'bg-slate-400'
              )}
              aria-hidden="true"
            />
            <span>{micEngine === 'whisper' ? 'Groq Whisper Mic' : 'Browser Mic'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setTypeMode((m) => !m)}
          aria-label={typeMode ? 'Use Mic' : 'Type / Wispr Flow'}
          className="min-h-[56px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-[16px] font-bold text-slate-800 shadow-sm transition-colors inline-flex items-center gap-2"
        >
          <svg
            className="w-5 h-5 text-teal-700"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12"
            />
          </svg>
          <span>
            {typeMode ? `${t('USE_MIC', lang)} (Whisper / Browser)` : t('TYPE_WISPR', lang)}
          </span>
        </button>
      </div>
    </div>
  );
}
