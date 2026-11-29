import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { LangCode } from '../types';
import type { LangChip } from '../speech/types';
import { LangPicker } from '../voice';
import { VoiceLab } from '../pages/VoiceLab';
import { MobileHome } from '../mobile/MobileHome';
import { CaptureMode } from './capture/CaptureMode';
import { FieldMode } from './field/FieldMode';
import { t } from './strings';
import {
  loadSavedLang,
  loadSavedTab,
  lockNurseKiosk,
  resetDemoData,
  saveLang,
  saveTab,
  useBmeSession,
  type AppTab,
} from './store';

function chipToLangCode(chip: LangChip): LangCode {
  switch (chip) {
    case 'hindi':
      return 'hi';
    case 'tamil':
      return 'ta';
    case 'hinglish':
    case 'tanglish':
    default:
      return 'en';
  }
}

export function App() {
  const [tab, setTab] = useState<AppTab>(() => {
    if (Capacitor.isNativePlatform()) return 'mobile';
    return loadSavedTab();
  });
  const [lang, setLang] = useState<LangCode>(() => loadSavedLang());
  const [incomingTranscript, setIncomingTranscript] = useState<string>('');
  const [fromMobileHome, setFromMobileHome] = useState<boolean>(false);
  const bmeSession = useBmeSession();
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleTabChange = (next: AppTab) => {
    if (next !== 'field' && next !== 'capture') {
      setIncomingTranscript('');
    }
    setFromMobileHome(false);
    setTab(next);
    saveTab(next);
    if (pathname === '/voice-lab') {
      window.history.pushState({}, '', '/');
      setPathname('/');
    }
  };

  const handleOpenVoiceLab = () => {
    window.history.pushState({}, '', '/voice-lab');
    setPathname('/voice-lab');
  };

  const handleLangChange = (next: LangCode) => {
    setLang(next);
    saveLang(next);
  };

  const handleResetDemo = () => {
    resetDemoData();
    window.location.reload();
  };

  const handleSelectNurse = (transcript: string, chip: LangChip) => {
    const nextLang = chipToLangCode(chip);
    setLang(nextLang);
    saveLang(nextLang);
    setIncomingTranscript(transcript);
    setFromMobileHome(true);
    setTab('field');
    saveTab('field');
  };

  const handleSelectEngineer = (transcript: string, chip: LangChip) => {
    const nextLang = chipToLangCode(chip);
    setLang(nextLang);
    saveLang(nextLang);
    setIncomingTranscript(transcript);
    setFromMobileHome(true);
    setTab('capture');
    saveTab('capture');
  };

  const isVoiceLab = pathname === '/voice-lab';

  if (!isVoiceLab && tab === 'mobile') {
    return (
      <MobileHome
        onSelectNurse={handleSelectNurse}
        onSelectEngineer={handleSelectEngineer}
        onOpenDesktopView={() => handleTabChange('field')}
      />
    );
  }

  return (
    <div className="min-h-screen text-slate-900 overflow-x-hidden flex flex-col">
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/90 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center shadow-md shadow-teal-600/20 shrink-0"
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
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-extrabold text-slate-900 tracking-tight leading-none truncate">
                    MedSutra
                  </h1>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[16px] font-bold">
                    <span className="w-2 h-2 rounded-full bg-green-500" />
                    {t('SAFETY_VERIFIED_PILL', lang)}
                  </span>
                </div>
                <p className="hidden sm:block text-[16px] text-slate-600 font-medium leading-tight truncate mt-0.5">
                  {t('BRAND_SUBTITLE', lang)}
                </p>
              </div>
            </div>

            <div className="md:hidden shrink-0">
              <LangPicker value={lang} onChange={handleLangChange} />
            </div>
          </div>

          <div className="flex items-center gap-3 justify-between md:justify-end">
            <nav
              className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200/90 w-full md:w-auto md:min-w-[330px]"
              aria-label="Primary Mode"
            >
              <button
                type="button"
                onClick={() => handleTabChange('capture')}
                aria-label="BME Capture"
                className={`min-h-[56px] rounded-xl font-bold px-2.5 sm:px-4 py-2 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  !isVoiceLab && tab === 'capture'
                    ? 'bg-white text-teal-800 shadow-sm ring-1 ring-slate-200'
                    : 'bg-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <svg
                  className="w-5 h-5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5"
                  />
                </svg>
                <span>{t('TAB_CAPTURE', lang)}</span>
              </button>
              <button
                type="button"
                onClick={() => handleTabChange('field')}
                aria-label="PHC Field"
                className={`min-h-[56px] rounded-xl font-bold px-2.5 sm:px-4 py-2 transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  !isVoiceLab && tab === 'field'
                    ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/20'
                    : 'bg-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <svg
                  className="w-5 h-5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
                  />
                </svg>
                <span>{t('TAB_FIELD', lang)}</span>
              </button>
            </nav>

            <div className="hidden md:block shrink-0">
              <LangPicker value={lang} onChange={handleLangChange} />
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex-1">
        {isVoiceLab ? (
          <VoiceLab />
        ) : tab === 'capture' ? (
          <CaptureMode
            lang={lang}
            initialTranscript={incomingTranscript}
            onBackToHome={fromMobileHome ? () => handleTabChange('mobile') : undefined}
            onSwitchToField={() => handleTabChange('field')}
          />
        ) : (
          <FieldMode
            lang={lang}
            onLangChange={handleLangChange}
            initialTranscript={incomingTranscript}
            onBackToHome={fromMobileHome ? () => handleTabChange('mobile') : undefined}
          />
        )}
      </main>

      <footer className="border-t border-slate-200/80 bg-white/50 mt-6">
        <div className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[16px] text-slate-600 font-medium">
            <span className="inline-flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-teal-600" aria-hidden="true" />
              <span>{t('OFFLINE_DB_FOOTER', lang)}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border text-[16px] font-bold ${
                bmeSession.role === 'bme'
                  ? 'bg-teal-50 border-teal-300 text-teal-900'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
              data-testid="role-status-badge"
            >
              {bmeSession.role === 'bme'
                ? `BME: ${bmeSession.engineerId ?? 'BME-01'}`
                : 'Nurse Kiosk (Field Only)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {bmeSession.role === 'bme' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    lockNurseKiosk();
                    handleTabChange('field');
                  }}
                  className="min-h-[56px] px-3 py-2 rounded-xl text-[16px] font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors whitespace-nowrap"
                >
                  Lock Kiosk
                </button>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="min-h-[56px] px-3 py-2 rounded-xl text-[16px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors whitespace-nowrap"
                  title="Restore seeded demo guide"
                >
                  Reset demo data
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => handleTabChange('mobile')}
              className="min-h-[56px] px-3 py-2 rounded-xl text-[16px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors whitespace-nowrap"
            >
              Mobile Home
            </button>

            <button
              type="button"
              onClick={handleOpenVoiceLab}
              className="min-h-[56px] px-3 py-2 rounded-xl text-[16px] font-bold text-teal-800 hover:bg-teal-50 transition-colors whitespace-nowrap"
            >
              {isVoiceLab ? 'Voice Lab Active' : 'Voice Lab'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
