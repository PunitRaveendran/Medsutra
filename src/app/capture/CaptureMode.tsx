import { useEffect, useState } from 'react';
import { FaultGraph } from '../../components/FaultGraph';
import {
  DEFAULT_VERIFY_LANGS,
  NumberFidelityError,
  applyAnswer,
  compileTranscript,
  gapToQuestion,
  gate,
  subscribeOfflineReplay,
  validate,
  verifyTree,
} from '../../engine';
import { SAMPLE_BME_HINGLISH, SAMPLE_BME_TANGLISH } from '../../fixtures/samples';
import type { FaultTree, Gap, LangCode, ListenResult } from '../../types';
import { PushToTalk, listenTyped, recordClip, speak } from '../../voice';
import {
  deleteTree,
  lockNurseKiosk,
  recordTreeApproval,
  saveTree,
  useBmeSession,
  useTreeApprovals,
  useTrees,
  verifyBmePin,
} from '../store';
import { t } from '../strings';

type CapturePhase =
  | 'IDLE'
  | 'COMPILING'
  | 'REVIEW_GAPS'
  | 'ASK_GAP'
  | 'ANSWERING'
  | 'CONFIRM_NUMBER'
  | 'RECORD_CLIP'
  | 'READY_TO_VERIFY'
  | 'VERIFYING'
  | 'VERIFIED';

export interface CaptureModeProps {
  lang: LangCode;
  initialTranscript?: string;
  onBackToHome?: () => void;
  onSwitchToField?: () => void;
}

export function CaptureMode({
  lang,
  initialTranscript = '',
  onBackToHome,
  onSwitchToField,
}: CaptureModeProps) {
  const bmeSession = useBmeSession();
  const isBmeUnlocked = bmeSession.role === 'bme';
  const approvals = useTreeApprovals();
  const savedTrees = useTrees();
  const [pinInput, setPinInput] = useState('');
  const [engineerIdInput, setEngineerIdInput] = useState('BME-01');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [phase, setPhase] = useState<CapturePhase>('IDLE');
  const [tree, setTree] = useState<FaultTree | null>(null);
  const [transcript, setTranscript] = useState('');
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [totalGapsAtCompile, setTotalGapsAtCompile] = useState(0);
  const [question, setQuestion] = useState('');
  const [lastCreatedIds, setLastCreatedIds] = useState<string[]>([]);
  const [pendingNumbers, setPendingNumbers] = useState<{ value: number; unit: string }[]>([]);
  const [pendingAnswerText, setPendingAnswerText] = useState('');
  const [errorAlert, setErrorAlert] = useState<{
    title: string;
    detail: string;
    invented?: number[];
  } | null>(null);
  const [recordingClip, setRecordingClip] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [offlineReplay, setOfflineReplay] = useState(false);
  const [kbOpen, setKbOpen] = useState(false);

  useEffect(() => {
    return subscribeOfflineReplay(setOfflineReplay);
  }, []);

  useEffect(() => {
    if (isBmeUnlocked && initialTranscript && phase === 'IDLE' && !tree) {
      void runCompile(listenTyped(initialTranscript, lang));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTranscript, isBmeUnlocked]);

  const syncGapsAndPhase = (nextTree: FaultTree, isInitialCompile = false) => {
    const nextGaps = validate(nextTree);
    setTree(nextTree);
    setGaps(nextGaps);
    if (isInitialCompile) {
      setTotalGapsAtCompile(nextGaps.length);
    }
    if (nextGaps.length === 0) {
      setPhase(nextTree.status === 'verified' ? 'VERIFIED' : 'READY_TO_VERIFY');
    } else {
      setPhase('ASK_GAP');
    }
  };

  useEffect(() => {
    if (phase !== 'ASK_GAP' || !tree || gaps.length === 0) return;
    let cancelled = false;
    (async () => {
      const q = await gapToQuestion(gaps[0], lang, tree);
      if (cancelled) return;
      setQuestion(q);
      setPhase('ANSWERING');
      void speak(q, lang);
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, tree, gaps, lang]);

  const runCompile = async (res: ListenResult) => {
    setErrorAlert(null);
    setToast(null);
    setTranscript(res.transcript);
    setPhase('COMPILING');
    try {
      const compiled = await compileTranscript(res.transcript, tree);
      syncGapsAndPhase(compiled, true);
    } catch (err) {
      if (err instanceof NumberFidelityError) {
        setErrorAlert({
          title: 'Number fidelity check blocked invented numbers',
          detail: err.message,
          invented: err.inventedNumbers,
        });
      } else {
        setErrorAlert({
          title: 'Compile error',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      setPhase(tree ? 'ANSWERING' : 'IDLE');
    }
  };

  const applyBmeAnswer = async (answerText: string) => {
    if (!tree || gaps.length === 0) return;
    setErrorAlert(null);
    const prevIds = new Set(tree.nodes.map((n) => n.id));
    try {
      const updated = await applyAnswer(tree, gaps[0], answerText);
      const created = updated.nodes
        .filter((n) => !prevIds.has(n.id))
        .map((n) => n.id);
      setTree(updated);
      setGaps(validate(updated));
      setLastCreatedIds(created);
      if (created.length > 0) {
        setPhase('RECORD_CLIP');
      } else {
        syncGapsAndPhase(updated);
      }
    } catch (err) {
      if (err instanceof NumberFidelityError) {
        setErrorAlert({
          title: 'Number fidelity check blocked invented numbers',
          detail: err.message,
          invented: err.inventedNumbers,
        });
      } else {
        setErrorAlert({
          title: 'Could not apply answer',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      setPhase('ANSWERING');
    }
  };

  const handleAnswerResult = async (res: ListenResult) => {
    const gateRes = gate(res);
    if (!gateRes.ok) {
      if (gateRes.reason === 'NUMBER_NEEDS_CONFIRM') {
        setPendingNumbers(gateRes.numbers ?? []);
        setPendingAnswerText(res.transcript);
        setPhase('CONFIRM_NUMBER');
        return;
      }
      setErrorAlert({
        title: gateRes.reason === 'NOISE' ? 'Too much background noise' : 'Unclear audio',
        detail: t(gateRes.reason === 'NOISE' ? 'NOISE' : 'LOW_CONF', lang),
      });
      return;
    }
    await applyBmeAnswer(res.transcript);
  };

  const handleRecordClip = async () => {
    if (!tree) return;
    setRecordingClip(true);
    try {
      const { clip_id } = await recordClip(4000);
      const createdSet = new Set(lastCreatedIds);
      const updated: FaultTree = {
        ...tree,
        nodes: tree.nodes.map((n) =>
          createdSet.has(n.id)
            ? { ...n, audio_clip_id: clip_id, audio_clip_label: 'Engineer voice (4s)' }
            : n
        ),
      };
      syncGapsAndPhase(updated);
    } catch (err) {
      setErrorAlert({
        title: 'Clip recording failed',
        detail: err instanceof Error ? err.message : String(err),
      });
      syncGapsAndPhase(tree);
    } finally {
      setRecordingClip(false);
    }
  };

  const handleSkipClip = () => {
    if (!tree) return;
    syncGapsAndPhase(tree);
  };

  const handleVerifyAndPublish = async () => {
    if (!tree || !isBmeUnlocked) return;
    setErrorAlert(null);
    setPhase('VERIFYING');
    try {
      const verified = await verifyTree(tree, DEFAULT_VERIFY_LANGS);
      saveTree(verified);
      const approver = bmeSession.engineerId ?? 'BME-01';
      recordTreeApproval(verified.id, approver);
      setTree(verified);
      setGaps([]);
      setPhase('VERIFIED');
      setToast(`Approved by ${approver} · Available in PHC Field Mode`);
    } catch (err) {
      setErrorAlert({
        title: 'Verification failed',
        detail: err instanceof Error ? err.message : String(err),
      });
      setPhase('READY_TO_VERIFY');
    }
  };

  const handleUnlockBme = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      await verifyBmePin(pinInput, engineerIdInput);
      setPinInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authorization failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetNew = () => {
    setTree(null);
    setGaps([]);
    setTotalGapsAtCompile(0);
    setTranscript('');
    setQuestion('');
    setLastCreatedIds([]);
    setErrorAlert(null);
    setToast(null);
    setPhase('IDLE');
  };

  const isVerified = tree?.status === 'verified';
  const totalGaps = Math.max(totalGapsAtCompile, gaps.length);
  const currentStepNum = Math.max(1, totalGaps - gaps.length + 1);

  if (!isBmeUnlocked) {
    return (
      <div className="max-w-lg mx-auto py-4" data-testid="bme-lock-screen">
        <div className="clinical-card rounded-3xl border-2 border-amber-400/80 p-5 sm:p-7 space-y-5 shadow-md">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-950 text-[16px] font-extrabold">
              <svg
                className="w-4 h-4 text-amber-700 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                />
              </svg>
              Nurse Kiosk Active
            </span>
            {onBackToHome && (
              <button
                type="button"
                onClick={onBackToHome}
                className="min-h-[56px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-[16px] font-bold text-slate-800"
              >
                ← Home
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <h2 className="text-2xl font-extrabold text-slate-900">BME Capture Locked</h2>
            <p className="text-[16px] text-slate-600 leading-snug">
              PHC Field triage remains open for nurses. Enter Biomedical Engineer authorization to
              dictate, edit, verify, publish, or delete device fault trees.
            </p>
          </div>

          {initialTranscript && (
            <div className="rounded-2xl bg-teal-50 border border-teal-200 p-3.5 text-[16px] text-teal-950">
              <p className="font-bold">Queued Engineer Dictation:</p>
              <p className="mt-0.5 italic">“{initialTranscript}”</p>
            </div>
          )}

          {authError && (
            <div
              className="rounded-2xl bg-red-50 border-2 border-red-300 p-3.5 text-[16px] font-bold text-red-900"
              data-testid="bme-auth-error"
            >
              {authError}
            </div>
          )}

          <form onSubmit={(e) => void handleUnlockBme(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="bme-engineer-id"
                className="block text-[16px] font-bold text-slate-800"
              >
                Engineer ID
              </label>
              <input
                id="bme-engineer-id"
                type="text"
                value={engineerIdInput}
                onChange={(e) => setEngineerIdInput(e.target.value)}
                placeholder="BME-01"
                className="w-full min-h-[56px] rounded-xl border border-slate-300 bg-white px-4 text-[18px] font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="bme-pin-input"
                className="block text-[16px] font-bold text-slate-800"
              >
                Biomedical Engineer PIN
              </label>
              <input
                id="bme-pin-input"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PIN"
                className="w-full min-h-[56px] rounded-xl border border-slate-300 bg-white px-4 text-[18px] font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <p className="text-[16px] text-slate-500">
                Demo PIN: <span className="font-mono font-bold text-slate-700">2468</span> (override
                via <code className="font-mono">BME_ACCESS_PIN</code> in <code className="font-mono">.env</code>)
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={authLoading || !pinInput.trim()}
                className="flex-1 min-h-[56px] rounded-2xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-extrabold text-[18px] px-5 shadow-md transition-colors"
              >
                {authLoading ? 'Verifying…' : 'Unlock BME Studio'}
              </button>
              {onSwitchToField && (
                <button
                  type="button"
                  onClick={onSwitchToField}
                  className="min-h-[56px] rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-[16px] px-4 transition-colors"
                >
                  Back to PHC Field
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Status & Tacit Knowledge Base Bar */}
      <div className="clinical-card rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="min-h-[56px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-[16px] font-bold text-slate-800 shadow-sm"
            >
              ← Home
            </button>
          )}
          <span
            className={`px-3.5 py-1 rounded-full text-[16px] font-extrabold border ${
              isVerified
                ? 'bg-green-100 text-green-900 border-green-400'
                : 'bg-amber-100 text-amber-950 border-amber-400'
            }`}
            data-testid="capture-status-badge"
          >
            {isVerified ? 'Verified' : 'Draft'}
          </span>
          <span className="font-extrabold text-slate-900 truncate">
            {tree ? `${tree.device_name} (${tree.device_id})` : 'New Troubleshooting Tree'}
          </span>
          {offlineReplay && (
            <span
              className="px-3 py-0.5 rounded-full bg-slate-200 text-slate-900 text-[16px] font-bold"
              data-testid="offline-replay-badge"
            >
              offline replay
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setKbOpen((o) => !o)}
            className="min-h-[56px] px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[16px] font-bold text-slate-800 inline-flex items-center gap-2 shadow-sm"
          >
            <svg className="w-5 h-5 text-teal-700" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375" />
            </svg>
            <span>Knowledge Base ({savedTrees.length})</span>
          </button>
          {tree && (
            <button
              type="button"
              onClick={handleResetNew}
              className="min-h-[56px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-[16px] font-bold text-slate-900 shadow-sm"
            >
              New procedure
            </button>
          )}
          <button
            type="button"
            onClick={() => lockNurseKiosk()}
            className="min-h-[56px] px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[16px] font-bold text-amber-950 shadow-sm"
            title="Lock studio back to Nurse Kiosk mode"
          >
            Lock Kiosk
          </button>
        </div>
      </div>

      {/* Tacit Knowledge Base Inspector Drawer */}
      {kbOpen && (
        <div className="clinical-card rounded-3xl border-2 border-slate-300 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h3 className="text-lg font-extrabold text-slate-900">
              Tacit Knowledge Database (Local)
            </h3>
            <button
              type="button"
              onClick={() => setKbOpen(false)}
              className="min-h-[56px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[16px] font-bold text-slate-900"
            >
              Close
            </button>
          </div>
          {savedTrees.length === 0 ? (
            <p className="text-[16px] text-slate-600">
              Knowledge base is empty. Dictate a procedure or click Reset demo data.
            </p>
          ) : (
            <ul className="space-y-2.5 max-h-72 overflow-y-auto">
              {savedTrees.map((saved) => (
                <li
                  key={saved.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-center justify-between gap-2 flex-wrap"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">
                      {saved.device_name} ({saved.device_id})
                    </p>
                    <p className="text-[16px] text-slate-600">
                      {saved.nodes.length} nodes ·{' '}
                      <span
                        className={
                          saved.status === 'verified'
                            ? 'text-green-700 font-bold'
                            : 'text-amber-700 font-bold'
                        }
                      >
                        {saved.status}
                      </span>
                      {approvals[saved.id]?.approved_by && (
                        <span> · Approved by {approvals[saved.id].approved_by}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setKbOpen(false);
                        setToast(null);
                        syncGapsAndPhase(saved, true);
                      }}
                      className="min-h-[56px] px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-[16px] font-bold text-slate-900 shadow-sm"
                    >
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTree(saved.id)}
                      className="min-h-[56px] px-4 rounded-xl bg-red-50 border border-red-200 hover:bg-red-100 text-[16px] font-bold text-red-800"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {toast && (
        <div
          className="rounded-2xl bg-green-600 text-white p-4 font-extrabold text-center shadow-md border border-green-700 flex items-center justify-center gap-2"
          data-testid="verified-toast"
        >
          <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
          <span>{toast}</span>
        </div>
      )}

      {errorAlert && (
        <div
          className="rounded-2xl bg-amber-50 border-2 border-amber-500 p-4 space-y-2 text-amber-950 shadow-sm"
          data-testid="capture-alert"
        >
          <p className="font-extrabold text-lg">{errorAlert.title}</p>
          <p className="text-[16px]">{errorAlert.detail}</p>
          {errorAlert.invented && (
            <p className="font-mono font-bold text-red-700">
              Invented: {errorAlert.invented.join(', ')}
            </p>
          )}
        </div>
      )}

      {phase === 'IDLE' && (
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="clinical-card rounded-3xl p-5 sm:p-7 space-y-6">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-950 text-[16px] font-bold">
                Tacit Knowledge Compiler
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Dictate procedure
              </h2>
              <p className="text-[16px] text-slate-600 max-w-lg mx-auto">
                Explain a device fix in Hinglish, Tanglish, or via Wispr Flow—our validator flags
                every missing safety lockout and branch automatically.
              </p>
            </div>

            <PushToTalk
              lang={lang}
              label="Dictate procedure"
              onResult={(res) => void runCompile(res)}
              onError={(err) => setErrorAlert({ title: 'Mic error', detail: err.message })}
            />

            <div className="border-t border-slate-200 pt-5 space-y-3">
              <p className="text-[16px] text-slate-700 font-bold text-center">
                Sample BME Procedures
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void runCompile(listenTyped(SAMPLE_BME_HINGLISH, 'hi'))}
                  className="min-h-[56px] rounded-2xl border-2 border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-teal-950 font-bold px-4 py-3 text-[16px] transition-colors shadow-sm"
                >
                  Sample: Hinglish
                </button>
                <button
                  type="button"
                  onClick={() => void runCompile(listenTyped(SAMPLE_BME_TANGLISH, 'ta'))}
                  className="min-h-[56px] rounded-2xl border-2 border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-teal-950 font-bold px-4 py-3 text-[16px] transition-colors shadow-sm"
                >
                  Sample: Tanglish
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { step: '01', title: 'Dictate', desc: 'Speak naturally or trigger Wispr Flow' },
              { step: '02', title: 'Safety Check', desc: 'Red ghost nodes flag missing lockouts' },
              { step: '03', title: 'Publish', desc: 'Pre-translated across 8 Indian languages' },
            ].map((item) => (
              <div
                key={item.step}
                className="clinical-card rounded-2xl p-4 space-y-1"
              >
                <span className="font-mono font-extrabold text-teal-700 text-[16px]">
                  {item.step}
                </span>
                <p className="font-extrabold text-slate-900">{item.title}</p>
                <p className="text-[16px] text-slate-600 leading-snug">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {phase === 'COMPILING' && (
        <div className="max-w-2xl mx-auto clinical-card rounded-3xl p-6 space-y-4 text-center">
          <div className="inline-block w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xl font-extrabold text-slate-900">
            Compiling spoken procedure into fault tree…
          </p>
          <p className="text-[16px] text-slate-700 bg-slate-50 rounded-2xl p-4 border border-slate-200">
            “{transcript}”
          </p>
        </div>
      )}

      {tree && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Active Prompt / Gap / Clip / Verify Controls */}
          <div className="lg:col-span-5 space-y-4">
            {phase === 'ASK_GAP' && (
              <div className="rounded-3xl bg-amber-50 border-2 border-amber-400 p-5 text-center font-bold text-amber-950 shadow-sm">
                Preparing next validation question…
              </div>
            )}

            {phase === 'ANSWERING' && gaps.length > 0 && (
              <div
                className="rounded-3xl bg-amber-50 border-2 border-amber-500 p-5 sm:p-6 space-y-4 shadow-md"
                data-testid="gap-question-card"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full bg-amber-200 text-amber-950 font-extrabold text-[16px]">
                    Step {currentStepNum} of {totalGaps} ({gaps.length} remaining)
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-[16px] font-mono font-bold text-amber-900">
                    {gaps[0].kind}
                  </span>
                </div>
                <p className="text-xl font-extrabold text-slate-900 leading-snug">{question}</p>
                <PushToTalk
                  lang={lang}
                  label="Answer gap"
                  onResult={(res) => void handleAnswerResult(res)}
                  onError={(err) => setErrorAlert({ title: 'Mic error', detail: err.message })}
                />
              </div>
            )}

            {phase === 'CONFIRM_NUMBER' && (
              <div className="rounded-3xl bg-amber-50 border-2 border-amber-500 p-6 space-y-4 text-center shadow-md">
                <p className="font-extrabold text-lg text-amber-950">
                  {t('CONFIRM_NUMBER', lang, {
                    n: pendingNumbers
                      .map((n) => `${n.value}${n.unit ? ` ${n.unit}` : ''}`)
                      .join(', '),
                  })}
                </p>
                <div className="rounded-2xl bg-white border-2 border-amber-300 py-4 px-4 text-4xl font-mono font-extrabold text-slate-900">
                  {pendingNumbers
                    .map((n) => `${n.value}${n.unit ? ` ${n.unit}` : ''}`)
                    .join(', ')}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => void applyBmeAnswer(pendingAnswerText)}
                    className="min-h-[64px] rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-xl"
                  >
                    YES
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhase('ANSWERING')}
                    className="min-h-[64px] rounded-2xl bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xl"
                  >
                    NO
                  </button>
                </div>
              </div>
            )}

            {phase === 'RECORD_CLIP' && (
              <div
                className="clinical-card rounded-3xl border-2 border-teal-600 p-5 sm:p-6 space-y-4 text-center"
                data-testid="record-clip-card"
              >
                <span className="inline-block px-3.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-900 font-bold text-[16px]">
                  Optional Nurse Reassurance Clip
                </span>
                <p className="text-xl font-extrabold text-slate-900">
                  Now say it in 4 seconds for the nurse
                </p>
                <p className="text-[16px] text-slate-600">
                  Saved locally in IndexedDB and playable on the nurse&apos;s step card.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={recordingClip}
                    onClick={() => void handleRecordClip()}
                    className="min-h-[56px] rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold px-4 py-2.5 disabled:opacity-50 shadow-sm inline-flex items-center justify-center gap-2"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" />
                    </svg>
                    <span>{recordingClip ? 'Recording (4s)…' : 'Record 4s clip'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={recordingClip}
                    onClick={handleSkipClip}
                    className="min-h-[56px] rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 font-bold px-4 py-2.5"
                  >
                    Skip clip
                  </button>
                </div>
              </div>
            )}

            {phase === 'READY_TO_VERIFY' && (
              <div className="rounded-3xl bg-green-50 border-2 border-green-600 p-6 space-y-4 text-center shadow-md">
                <span className="inline-block px-4 py-1 rounded-full bg-green-600 text-white font-extrabold text-[16px]">
                  Validation Passed (0 Gaps)
                </span>
                <p className="text-xl font-extrabold text-green-950">
                  All safety lockouts and branches are complete!
                </p>
                <button
                  type="button"
                  onClick={() => void handleVerifyAndPublish()}
                  className="w-full min-h-[64px] rounded-2xl bg-gradient-to-r from-teal-600 to-teal-700 hover:from-teal-700 hover:to-teal-800 text-white font-extrabold text-xl shadow-md transition-all"
                >
                  Verify &amp; Publish
                </button>
              </div>
            )}

            {phase === 'VERIFYING' && (
              <div className="clinical-card rounded-3xl p-6 text-center space-y-3">
                <div className="inline-block w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin" />
                <p className="font-extrabold text-slate-900">
                  Pre-translating approved steps into 8 Indian languages…
                </p>
              </div>
            )}

            {phase === 'VERIFIED' && (
              <div className="rounded-3xl bg-green-50 border-2 border-green-600 p-6 space-y-2 text-center shadow-sm">
                <p className="text-xl font-extrabold text-green-950">
                  Published &amp; Locked
                </p>
                <p className="text-[16px] text-green-900">
                  Switch to <strong>PHC Field</strong> in the top bar to walk this guide in any
                  supported language.
                </p>
              </div>
            )}
          </div>

          {/* Right Main Area: Spoken Transcript + Interactive Fault Tree Canvas */}
          <div className="lg:col-span-7 space-y-3">
            {transcript && (
              <div className="clinical-card rounded-2xl px-4 py-3 text-[16px]">
                <span className="font-bold text-slate-500 uppercase tracking-wide mr-2">
                  Spoken Input:
                </span>
                <span className="text-slate-900 font-medium">“{transcript}”</span>
              </div>
            )}
            <FaultGraph tree={tree} gaps={gaps} activeGapIndex={0} />
          </div>
        </div>
      )}
    </div>
  );
}
