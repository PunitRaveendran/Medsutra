import React, { useEffect, useRef, useState } from 'react';
import type { LangChip, SttEngine } from '../speech/types';
import { selectSttEngine, whisperStt } from '../speech';
import { LanguageChips } from './components/LanguageChips';
import { RecordButton } from './components/RecordButton';
import { TranscriptBox } from './components/TranscriptBox';
import { ModeButtons } from './components/ModeButtons';
import { SAMPLE_BME_HINGLISH, SAMPLE_NURSE_HINDI, SAMPLE_NURSE_TAMIL } from '../fixtures/samples';

export interface MobileHomeProps {
  onSelectNurse: (transcript: string, lang: LangChip) => void;
  onSelectEngineer: (transcript: string, lang: LangChip) => void;
  onOpenDesktopView?: () => void;
}

export const MobileHome: React.FC<MobileHomeProps> = ({
  onSelectNurse,
  onSelectEngineer,
  onOpenDesktopView,
}) => {
  const [selectedLang, setSelectedLang] = useState<LangChip>('hinglish');
  const [transcript, setTranscript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isRecording) {
      setDuration(0);
      timerRef.current = window.setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording]);

  const currentEngineRef = useRef<SttEngine | null>(null);

  const handleToggleRecord = async () => {
    setErrorMessage(null);
    if (!isRecording) {
      try {
        let engine = selectSttEngine(selectedLang);
        let available = await engine.isAvailable();
        if (!available) {
          const whisperOk = await whisperStt.isAvailable();
          if (whisperOk) {
            engine = whisperStt;
            available = true;
          }
        }
        currentEngineRef.current = engine;
        if (!available) {
          setIsRecording(true);
          const sampleText =
            selectedLang === 'tamil'
              ? SAMPLE_NURSE_TAMIL
              : selectedLang === 'hindi'
                ? SAMPLE_NURSE_HINDI
                : SAMPLE_BME_HINGLISH;
          setTimeout(() => {
            setTranscript(sampleText);
            setIsRecording(false);
          }, 1200);
          return;
        }

        const granted = await engine.requestPermission();
        if (!granted) {
          setErrorMessage('Microphone permission denied.');
          return;
        }

        setIsRecording(true);
        await engine.start(selectedLang, (result) => {
          if (result.confidence === 0 && !result.text) {
            setIsRecording(false);
            setErrorMessage(
              'Browser speech recognition failed—tap Record again or switch to Type / Wispr Flow.'
            );
            currentEngineRef.current = whisperStt;
            return;
          }
          setTranscript(result.text);
        });
      } catch (err: unknown) {
        setIsRecording(false);
        setErrorMessage(err instanceof Error ? err.message : String(err));
      }
    } else {
      setIsRecording(false);
      if (currentEngineRef.current) {
        try {
          await currentEngineRef.current.stop();
        } catch {
          // Ignored
        }
      }
    }
  };

  const handleNurse = () => {
    if (transcript.trim()) {
      onSelectNurse(transcript.trim(), selectedLang);
    }
  };

  const handleEngineer = () => {
    if (transcript.trim()) {
      onSelectEngineer(transcript.trim(), selectedLang);
    }
  };

  const hasText = transcript.trim().length > 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between max-w-md mx-auto px-4 py-4 font-sans">
      <header className="flex items-center justify-between pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div
            className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center text-white shadow-md shadow-teal-600/20"
            aria-hidden="true"
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.3}
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3.75 12h3l2.25-5.25 4.5 10.5 2.25-5.25h4.5"
              />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight leading-none">
              MedSutra
            </h1>
            <span className="text-sm font-semibold text-teal-700 tracking-wide">
              Biomedical Voice Triage
            </span>
          </div>
        </div>

        {onOpenDesktopView && (
          <button
            type="button"
            onClick={onOpenDesktopView}
            className="min-h-[56px] text-sm px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 font-bold hover:bg-slate-100 transition whitespace-nowrap shadow-sm"
            title="Switch to Full Clinical Web View"
          >
            Desktop Mode
          </button>
        )}
      </header>

      <main className="flex-1 flex flex-col justify-around py-3">
        <div>
          <p className="text-sm font-bold text-center text-slate-500 uppercase tracking-wider mb-1">
            Select Language
          </p>
          <LanguageChips
            selected={selectedLang}
            onChange={(lang) => setSelectedLang(lang)}
            disabled={isRecording}
          />
        </div>

        <RecordButton
          isRecording={isRecording}
          onToggleRecord={handleToggleRecord}
          durationSeconds={duration}
          errorMessage={errorMessage}
        />

        <TranscriptBox
          transcript={transcript}
          onChange={setTranscript}
          lang={selectedLang}
          isListening={isRecording}
        />

        <div className="flex items-center justify-center gap-3 pt-1">
          <span className="text-sm text-slate-500">Sample:</span>
          <button
            type="button"
            onClick={() => setTranscript(SAMPLE_NURSE_TAMIL)}
            className="min-h-[44px] px-2 text-sm font-semibold text-teal-700 underline hover:text-teal-900"
          >
            Tamil
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => setTranscript(SAMPLE_NURSE_HINDI)}
            className="min-h-[44px] px-2 text-sm font-semibold text-teal-700 underline hover:text-teal-900"
          >
            Hindi
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => setTranscript(SAMPLE_BME_HINGLISH)}
            className="min-h-[44px] px-2 text-sm font-semibold text-teal-700 underline hover:text-teal-900"
          >
            Hinglish
          </button>
        </div>
      </main>

      <footer className="pt-2 border-t border-slate-200">
        <ModeButtons
          onNurseClick={handleNurse}
          onEngineerClick={handleEngineer}
          disabled={!hasText}
        />
      </footer>
    </div>
  );
};

export default MobileHome;
