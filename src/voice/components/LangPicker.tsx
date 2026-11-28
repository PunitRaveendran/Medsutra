import type { LangCode } from '../../types';

export const LANG_NATIVE_LABELS: Record<LangCode, string> = {
  en: 'English',
  hi: 'हिन्दी',
  ta: 'தமிழ்',
  te: 'తెలుగు',
  bn: 'বাংলা',
  mr: 'मराठी',
  gu: 'ગુજરાતી',
  kn: 'ಕನ್ನಡ',
  ml: 'മലയാളം',
  pa: 'ਪੰਜਾਬੀ',
  or: 'ଓଡ଼ିଆ',
  ur: 'اردو',
};

const ALL_LANGS = Object.keys(LANG_NATIVE_LABELS) as LangCode[];

export interface LangPickerProps {
  value: LangCode;
  onChange: (lang: LangCode) => void;
  detected?: LangCode | null;
}

export function LangPicker({ value, onChange, detected }: LangPickerProps) {
  return (
    <div className="inline-flex items-center gap-2 max-w-full">
      {detected && (
        <span className="hidden lg:inline-flex items-center gap-1.5 text-[16px] px-3 py-1.5 rounded-full bg-teal-50 text-teal-900 border border-teal-200 font-semibold">
          Detected: {LANG_NATIVE_LABELS[detected]}
        </span>
      )}
      <div className="relative inline-flex items-center">
        <svg
          className="w-5 h-5 text-teal-700 absolute left-3 pointer-events-none"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 21a9 9 0 100-18 9 9 0 000 18zM3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 010 18M12 3a14.5 14.5 0 000 18"
          />
        </svg>
        <label className="sr-only" htmlFor="lang-picker-select">
          Language
        </label>
        <select
          id="lang-picker-select"
          value={value}
          onChange={(e) => onChange(e.target.value as LangCode)}
          className="min-h-[56px] max-w-[162px] sm:max-w-none rounded-2xl bg-slate-50 hover:bg-teal-50 border border-slate-300 text-slate-900 font-bold pl-9 pr-3 py-2 text-[16px] shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-600 transition-colors cursor-pointer"
          aria-label="Language"
        >
          {ALL_LANGS.map((code) => (
            <option key={code} value={code}>
              {LANG_NATIVE_LABELS[code]} ({code.toUpperCase()})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
