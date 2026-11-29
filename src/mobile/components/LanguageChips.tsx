import React from 'react';
import type { LangChip } from '../../speech/types';
import { CHIP_LABELS } from '../../speech/types';

export interface LanguageChipsProps {
  selected: LangChip;
  onChange: (lang: LangChip) => void;
  disabled?: boolean;
}

const CHIPS: LangChip[] = ['hindi', 'hinglish', 'tamil', 'tanglish'];

export const LanguageChips: React.FC<LanguageChipsProps> = ({
  selected,
  onChange,
  disabled = false,
}) => {
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-2 py-2"
      role="group"
      aria-label="Language selection"
    >
      {CHIPS.map((chip) => {
        const isSelected = selected === chip;
        const info = CHIP_LABELS[chip];
        return (
          <button
            key={chip}
            type="button"
            disabled={disabled}
            onClick={() => onChange(chip)}
            data-testid={`chip-${chip}`}
            className={`min-h-[56px] px-4 py-2 rounded-full font-semibold text-base transition-all duration-150 flex items-center gap-1.5 ${
              isSelected
                ? 'bg-medsutra-600 text-white shadow-md ring-2 ring-medsutra-500 ring-offset-1'
                : 'bg-white border-2 border-medsutra-600 text-medsutra-700 hover:bg-medsutra-100 active:bg-medsutra-200'
            } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <span>{info.label}</span>
            {info.scriptLabel !== info.label && (
              <span className={`text-sm ${isSelected ? 'text-medsutra-100' : 'text-slate-500'}`}>
                ({info.scriptLabel})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
