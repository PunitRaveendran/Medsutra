import React from 'react';

export interface ModeButtonsProps {
  onNurseClick: () => void;
  onEngineerClick: () => void;
  disabled?: boolean;
}

export const ModeButtons: React.FC<ModeButtonsProps> = ({
  onNurseClick,
  onEngineerClick,
  disabled = false,
}) => {
  return (
    <div className="w-full pt-4 pb-2">
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onNurseClick}
          disabled={disabled}
          data-testid="nurse-button"
          aria-label="Proceed as Nurse to Field Mode"
          className={`min-h-[56px] py-3.5 px-4 rounded-2xl font-bold text-lg flex flex-col items-center justify-center transition-all duration-150 shadow-md ${
            disabled
              ? 'bg-slate-200 text-slate-400 border border-slate-300 opacity-60 cursor-not-allowed shadow-none'
              : 'bg-medsutra-600 text-white hover:bg-medsutra-700 active:bg-medsutra-700 cursor-pointer active:scale-[0.98]'
          }`}
        >
          <span>Nurse</span>
          <span className={`text-sm font-normal ${disabled ? 'text-slate-400' : 'text-medsutra-100'}`}>
            Field Triage Wizard
          </span>
        </button>

        <button
          type="button"
          onClick={onEngineerClick}
          disabled={disabled}
          data-testid="engineer-button"
          aria-label="Proceed as Engineer to Capture Mode"
          className={`min-h-[56px] py-3.5 px-4 rounded-2xl font-bold text-lg flex flex-col items-center justify-center transition-all duration-150 shadow-md ${
            disabled
              ? 'bg-slate-200 text-slate-400 border border-slate-300 opacity-60 cursor-not-allowed shadow-none'
              : 'bg-medsutra-600 text-white hover:bg-medsutra-700 active:bg-medsutra-700 cursor-pointer active:scale-[0.98]'
          }`}
        >
          <span>Engineer</span>
          <span className={`text-sm font-normal ${disabled ? 'text-slate-400' : 'text-medsutra-100'}`}>
            Capture Fault Tree
          </span>
        </button>
      </div>

      {disabled && (
        <p className="text-center text-sm text-slate-500 mt-2">
          Record or type the issue above to enable triage or capture.
        </p>
      )}
    </div>
  );
};
