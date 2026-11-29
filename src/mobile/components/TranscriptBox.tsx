import React from 'react';
import type { LangChip } from '../../speech/types';
import { CHIP_LABELS } from '../../speech/types';

export interface TranscriptBoxProps {
  transcript: string;
  onChange: (value: string) => void;
  lang: LangChip;
  isListening?: boolean;
}

export const TranscriptBox: React.FC<TranscriptBoxProps> = ({
  transcript,
  onChange,
  lang,
  isListening = false,
}) => {
  const currentLangName = CHIP_LABELS[lang]?.label ?? lang;

  return (
    <div className="w-full my-3">
      <div className="flex items-center justify-between mb-1.5 px-1">
        <label
          htmlFor="transcript-input"
          className="text-sm font-bold text-medsutra-900 flex items-center gap-2"
        >
          <span>Speech-to-Text</span>
          <span className="text-sm font-normal text-slate-500">({currentLangName})</span>
        </label>
        {isListening && (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-medsutra-700 bg-medsutra-100 px-2.5 py-0.5 rounded-full animate-pulse">
            <span className="w-2 h-2 rounded-full bg-medsutra-600" />
            Listening...
          </span>
        )}
      </div>

      <div className="relative">
        <textarea
          id="transcript-input"
          value={transcript}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`Spoken ${currentLangName} text will appear here. You can also tap here to type or edit manually...`}
          rows={4}
          data-testid="transcript-box"
          className="w-full p-3.5 text-base sm:text-lg bg-medsutra-50 border-2 border-medsutra-200 rounded-2xl text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-medsutra-500 focus:border-medsutra-600 transition-all resize-y shadow-inner font-sans"
        />
        {transcript.length > 0 && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute top-2.5 right-2.5 text-sm text-slate-600 hover:text-slate-900 bg-white/90 hover:bg-white px-2.5 py-1 rounded-md border border-slate-200 shadow-sm"
            aria-label="Clear transcript"
          >
            Clear
          </button>
        )}
      </div>
      <p className="text-sm text-slate-500 mt-1 px-1">
        Verify or correct numbers and equipment names before proceeding.
      </p>
    </div>
  );
};
