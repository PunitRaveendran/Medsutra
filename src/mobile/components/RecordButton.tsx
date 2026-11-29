import React from 'react';

export interface RecordButtonProps {
  isRecording: boolean;
  onToggleRecord: () => void;
  durationSeconds?: number;
  disabled?: boolean;
  permissionDenied?: boolean;
  errorMessage?: string | null;
}

export const RecordButton: React.FC<RecordButtonProps> = ({
  isRecording,
  onToggleRecord,
  durationSeconds = 0,
  disabled = false,
  permissionDenied = false,
  errorMessage,
}) => {
  const formatTimer = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60)
      .toString()
      .padStart(2, '0');
    const secs = (totalSec % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  return (
    <div className="flex flex-col items-center justify-center my-6 select-none">
      <div className="relative flex items-center justify-center">
        {isRecording && (
          <span
            className="absolute w-36 h-36 rounded-full bg-medsutra-500 opacity-40 animate-ping pointer-events-none"
            aria-hidden="true"
          />
        )}

        <button
          type="button"
          onClick={onToggleRecord}
          disabled={disabled || permissionDenied}
          aria-label={isRecording ? 'Stop recording' : 'Start recording'}
          data-testid="record-button"
          className={`relative z-10 w-28 h-28 rounded-full flex flex-col items-center justify-center transition-all duration-200 shadow-lg ${
            isRecording
              ? 'bg-medsutra-500 ring-4 ring-medsutra-200 scale-105'
              : 'bg-medsutra-600 hover:bg-medsutra-700 active:bg-medsutra-700'
          } ${disabled || permissionDenied ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <svg
            className="w-10 h-10 text-white"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            {isRecording ? (
              <rect x="6" y="6" width="12" height="12" rx="2" fill="white" />
            ) : (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
              />
            )}
          </svg>

          {isRecording && (
            <span className="text-white text-sm font-mono font-bold mt-1">
              {formatTimer(durationSeconds)}
            </span>
          )}
        </button>
      </div>

      <p className="mt-3 text-medsutra-900 font-bold text-lg text-center tracking-wide">
        {isRecording ? 'Tap to Stop' : 'TAP to Record'}
      </p>

      {permissionDenied && (
        <div className="mt-2 text-center text-sm font-medium text-amber-700 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200">
          Microphone access denied. Please allow microphone permissions in settings.
        </div>
      )}

      {errorMessage && !permissionDenied && (
        <div className="mt-2 text-center text-sm font-medium text-red-600 bg-red-50 px-3 py-1.5 rounded-lg border border-red-200">
          {errorMessage}
        </div>
      )}
    </div>
  );
};
