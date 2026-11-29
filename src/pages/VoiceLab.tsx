import { useEffect, useState } from 'react';
import type { LangCode, ListenResult } from '../types';
import o2LowPurity from '../fixtures/o2_low_purity.json';
import { whisperStt } from '../speech';
import {
  LangPicker,
  LANG_NATIVE_LABELS,
  PushToTalk,
  detectLangFromText,
  getClipDuration,
  listClipIds,
  playClip,
  recordClip,
  speak,
  useVoiceCoverage,
} from '../voice';

const ALL_LANGS = Object.keys(LANG_NATIVE_LABELS) as LangCode[];

export function VoiceLab() {
  const [lang, setLang] = useState<LangCode>('hi');
  const [lastResult, setLastResult] = useState<ListenResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [clips, setClips] = useState<Array<{ id: string; duration: number }>>([]);
  const [ttsStatus, setTtsStatus] = useState<string | null>(null);
  const [whisperRecording, setWhisperRecording] = useState(false);
  const [whisperOutput, setWhisperOutput] = useState<string>('');
  const coverage = useVoiceCoverage();

  const refreshClips = async () => {
    const ids = await listClipIds();
    const withDurations = await Promise.all(
      ids.map(async (id) => ({ id, duration: await getClipDuration(id) }))
    );
    setClips(withDurations);
  };

  useEffect(() => {
    void refreshClips();
  }, []);

  const handleRecord4s = async () => {
    setErrorMsg(null);
    setRecording(true);
    try {
      await recordClip(4000);
      await refreshClips();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRecording(false);
    }
  };

  const handleSpeakSample = async () => {
    const safeNode = o2LowPurity.nodes.find((n) => n.id === 'safe_unplug');
    const i18nMap = safeNode?.i18n as Record<string, string> | undefined;
    const sample =
      i18nMap?.[lang] ??
      safeNode?.canonical_prompt ??
      'Stop. Unplug mains power before touching the rear panel.';
    const res = await speak(sample, lang);
    setTtsStatus(res.spoken ? `Spoke (${lang})` : `Not spoken: ${res.reason ?? 'UNKNOWN'}`);
  };

  const handleToggleWhisper = async () => {
    setErrorMsg(null);
    if (!whisperRecording) {
      try {
        setWhisperRecording(true);
        await whisperStt.start(lang, (res) => {
          setWhisperOutput(res.text);
        });
      } catch (err) {
        setWhisperRecording(false);
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } else {
      setWhisperRecording(false);
      await whisperStt.stop();
    }
  };

  const detected = lastResult ? detectLangFromText(lastResult.transcript) : null;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="clinical-card rounded-3xl p-5 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">Voice Lab</h2>
          <p className="text-[16px] text-slate-600">
            STT diagnostics, ambient dB meter, 4s IndexedDB clips, and TTS coverage
          </p>
        </div>
        <LangPicker value={lang} onChange={setLang} detected={detected} />
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-red-50 border-2 border-red-300 text-red-900 p-4 text-[16px] font-semibold">
          {errorMsg}
        </div>
      )}

      <section className="clinical-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h3 className="text-lg font-extrabold text-slate-900">1. Push-to-Talk &amp; Noise Meter</h3>
        <PushToTalk
          lang={lang}
          onResult={(res) => {
            setErrorMsg(null);
            setLastResult(res);
          }}
          onError={(err) => setErrorMsg(`${err.name}: ${err.message}`)}
        />
        <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 overflow-x-auto text-[16px] font-mono">
          <pre data-testid="voice-lab-json">
            {lastResult ? JSON.stringify(lastResult, null, 2) : 'No ListenResult yet'}
          </pre>
        </div>
      </section>

      <section className="clinical-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h3 className="text-lg font-extrabold text-slate-900">
          2. 4-Second Engineer Clips (IndexedDB)
        </h3>
        <button
          type="button"
          onClick={handleRecord4s}
          disabled={recording}
          className="min-h-[56px] px-5 py-2.5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50 shadow-sm"
        >
          {recording ? 'Recording (4s max)…' : 'Record 4s'}
        </button>
        {clips.length === 0 ? (
          <p className="text-[16px] text-slate-600">No saved clips yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {clips.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-2 border border-slate-200 bg-slate-50 rounded-2xl p-3.5"
              >
                <span className="text-[16px] font-mono font-semibold truncate text-slate-900">
                  {c.id} ({c.duration}s)
                </span>
                <button
                  type="button"
                  onClick={() => void playClip(c.id)}
                  className="min-h-[56px] px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 font-bold text-slate-900 shrink-0 shadow-sm"
                >
                  Play
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="clinical-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-lg font-extrabold text-slate-900">3. TTS &amp; Voice Coverage</h3>
          <button
            type="button"
            onClick={handleSpeakSample}
            className="min-h-[56px] px-5 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-sm"
          >
            Test Speak ({lang})
          </button>
        </div>
        {ttsStatus && (
          <p className="text-[16px] font-semibold text-teal-900 bg-teal-50 border border-teal-200 rounded-2xl px-4 py-2.5">
            {ttsStatus}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ALL_LANGS.map((code) => (
            <div
              key={code}
              className="flex items-center justify-between border border-slate-200 bg-slate-50 rounded-2xl px-4 py-3 text-[16px]"
            >
              <span className="font-semibold text-slate-900">
                {LANG_NATIVE_LABELS[code]} ({code})
              </span>
              <span
                className={
                  coverage[code]
                    ? 'font-extrabold text-green-700 font-mono'
                    : 'font-bold text-red-700 font-mono'
                }
              >
                {coverage[code] ? 'YES' : 'NO_VOICE'}
              </span>
            </div>
          ))}
        </div>
        <p className="text-[16px] text-slate-600 leading-snug">
          Note: Browser TTS only shows languages whose speech packs are installed on this OS (Windows
          defaults to English &amp; Hindi; install regional voices in Windows Settings → Time &amp;
          language → Speech, or use Android / 4s Engineer Audio Clips).
        </p>
      </section>

      <section className="clinical-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900">
              4. Whisper Cloud STT (/api/stt)
            </h3>
            <p className="text-[16px] text-slate-600">
              Records audio and transcribes via medical-prompt Whisper serverless proxy
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleWhisper()}
            className={`min-h-[56px] px-5 rounded-2xl font-bold shadow-sm text-white ${
              whisperRecording ? 'bg-red-600 hover:bg-red-700' : 'bg-teal-600 hover:bg-teal-700'
            }`}
          >
            {whisperRecording ? 'Stop & Transcribe' : 'Record for Whisper'}
          </button>
        </div>
        {whisperOutput && (
          <div className="rounded-2xl bg-slate-900 text-slate-100 p-4 font-mono text-[16px]">
            {whisperOutput}
          </div>
        )}
      </section>
    </div>
  );
}
