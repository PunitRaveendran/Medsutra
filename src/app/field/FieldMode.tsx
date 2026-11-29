import { useEffect, useReducer, useState } from 'react';
import clsx from 'clsx';
import { buildTicket, gate, matchSymptom } from '../../engine';
import { SAMPLE_NURSE_HINDI, SAMPLE_NURSE_TAMIL } from '../../fixtures/samples';
import type { FaultTree, FTNode, GateResult, LangCode, ListenResult, Ticket } from '../../types';
import {
  LANG_NATIVE_LABELS,
  LangPicker,
  PushToTalk,
  detectLangFromText,
  listenTyped,
  playClip,
  speak,
} from '../../voice';
import { saveTicket, useTickets, useTrees } from '../store';
import { t } from '../strings';
import { classifyYesNoDone } from '../yesno';
import { TicketView } from './TicketView';

type FieldPhase =
  | 'IDLE'
  | 'LISTENING'
  | 'GATING'
  | 'CONFIRM_NUMBER'
  | 'REPROMPT'
  | 'PICK_LANG'
  | 'MATCHING'
  | 'NO_GUIDE'
  | 'SAFETY'
  | 'CHECK'
  | 'ACTION'
  | 'ESCALATE'
  | 'TICKET';

interface FieldState {
  phase: FieldPhase;
  lang: LangCode;
  detectedLang: LangCode | null;
  symptomText: string;
  pendingResult: ListenResult | null;
  repromptReason: 'NOISE' | 'LOW_CONF' | null;
  confirmNumbers: { value: number; unit: string }[];
  returnToPhase: 'MATCHING' | 'CHECK' | 'SAFETY';
  tree: FaultTree | null;
  currentNodeId: string | null;
  path: string[];
  ticket: Ticket | null;
  errorMsg: string | null;
}

type FieldAction =
  | { type: 'RESET'; lang: LangCode }
  | { type: 'SET_LANG'; lang: LangCode }
  | { type: 'GOT_LISTEN'; result: ListenResult; detected: LangCode | null; gateRes: GateResult }
  | { type: 'PICKED_LANG'; lang: LangCode }
  | { type: 'CONFIRM_NUM_YES' }
  | { type: 'CONFIRM_NUM_NO' }
  | { type: 'MATCHED'; tree: FaultTree | null }
  | { type: 'ADVANCE_NODE'; nextId: string; pathEntry?: string }
  | { type: 'ACTION_FIXED' }
  | { type: 'TO_ESCALATE'; escalateNodeId?: string }
  | { type: 'TO_TICKET'; ticket: Ticket }
  | { type: 'UPDATE_TICKET_WARD'; ward: string }
  | { type: 'SET_ERROR'; message: string };

function extractWard(text: string): string | undefined {
  const m = text.match(/\bward\s+([a-z0-9-]+)\b/i);
  return m ? `Ward ${m[1]}` : undefined;
}

function getInitialState(lang: LangCode): FieldState {
  return {
    phase: 'IDLE',
    lang,
    detectedLang: null,
    symptomText: '',
    pendingResult: null,
    repromptReason: null,
    confirmNumbers: [],
    returnToPhase: 'MATCHING',
    tree: null,
    currentNodeId: null,
    path: [],
    ticket: null,
    errorMsg: null,
  };
}

function phaseForNode(node: FTNode | undefined): FieldPhase {
  if (!node) return 'ESCALATE';
  if (node.type === 'SafetyLockout') return 'SAFETY';
  if (node.type === 'Check') return 'CHECK';
  if (node.type === 'Action') return 'ACTION';
  if (node.type === 'Escalate') return 'ESCALATE';
  return 'CHECK';
}

function fieldReducer(state: FieldState, action: FieldAction): FieldState {
  switch (action.type) {
    case 'RESET':
      return getInitialState(action.lang);

    case 'SET_LANG':
      return { ...state, lang: action.lang };

    case 'SET_ERROR':
      return { ...state, errorMsg: action.message };

    case 'GOT_LISTEN': {
      const { result, detected, gateRes } = action;
      const inStep =
        state.phase === 'CHECK' || state.phase === 'SAFETY' || state.returnToPhase !== 'MATCHING';
      const activeReturn: 'MATCHING' | 'CHECK' | 'SAFETY' =
        state.phase === 'CHECK'
          ? 'CHECK'
          : state.phase === 'SAFETY'
            ? 'SAFETY'
            : state.phase === 'REPROMPT' || state.phase === 'CONFIRM_NUMBER'
              ? state.returnToPhase
              : 'MATCHING';

      if (!gateRes.ok) {
        if (gateRes.reason === 'NUMBER_NEEDS_CONFIRM') {
          return {
            ...state,
            phase: 'CONFIRM_NUMBER',
            pendingResult: result,
            confirmNumbers: gateRes.numbers ?? [],
            returnToPhase: activeReturn,
            errorMsg: null,
          };
        }
        return {
          ...state,
          phase: 'REPROMPT',
          pendingResult: result,
          repromptReason: gateRes.reason === 'NOISE' ? 'NOISE' : 'LOW_CONF',
          returnToPhase: activeReturn,
          errorMsg: null,
        };
      }

      if (activeReturn === 'MATCHING') {
        if (!detected) {
          return {
            ...state,
            phase: 'PICK_LANG',
            symptomText: result.transcript,
            detectedLang: null,
            pendingResult: result,
            errorMsg: null,
          };
        }
        return {
          ...state,
          phase: 'MATCHING',
          lang: detected,
          detectedLang: detected,
          symptomText: result.transcript,
          pendingResult: result,
          errorMsg: null,
        };
      }

      if (inStep) {
        return {
          ...state,
          phase: activeReturn,
          pendingResult: result,
          errorMsg: null,
        };
      }

      return state;
    }

    case 'PICKED_LANG':
      return {
        ...state,
        lang: action.lang,
        detectedLang: action.lang,
        phase: 'MATCHING',
      };

    case 'CONFIRM_NUM_YES': {
      if (!state.pendingResult) return state;
      if (state.returnToPhase === 'MATCHING') {
        const detected = state.detectedLang ?? detectLangFromText(state.pendingResult.transcript);
        if (!detected) {
          return {
            ...state,
            phase: 'PICK_LANG',
            symptomText: state.pendingResult.transcript,
          };
        }
        return {
          ...state,
          phase: 'MATCHING',
          lang: detected,
          detectedLang: detected,
          symptomText: state.pendingResult.transcript,
        };
      }
      return {
        ...state,
        phase: state.returnToPhase,
      };
    }

    case 'CONFIRM_NUM_NO':
      return state.returnToPhase === 'MATCHING'
        ? getInitialState(state.lang)
        : { ...state, phase: state.returnToPhase, pendingResult: null };

    case 'MATCHED': {
      if (!action.tree) {
        return { ...state, phase: 'NO_GUIDE', tree: null };
      }
      const rootNode = action.tree.nodes.find((n) => n.id === action.tree!.root);
      const firstId = rootNode?.type === 'Symptom' ? rootNode.next ?? rootNode.id : action.tree.root;
      const firstNode = action.tree.nodes.find((n) => n.id === firstId);
      const nextPhase = phaseForNode(firstNode);
      const initialPath = rootNode ? [rootNode.id] : [];
      if (firstNode) initialPath.push(firstNode.id);
      return {
        ...state,
        tree: action.tree,
        currentNodeId: firstNode?.id ?? null,
        path: initialPath,
        phase: nextPhase,
      };
    }

    case 'ADVANCE_NODE': {
      if (!state.tree) return state;
      const nextNode = state.tree.nodes.find((n) => n.id === action.nextId);
      const updatedPath = action.pathEntry
        ? [...state.path.slice(0, -1), action.pathEntry, ...(nextNode ? [nextNode.id] : [])]
        : [...state.path, ...(nextNode ? [nextNode.id] : [])];
      return {
        ...state,
        currentNodeId: nextNode?.id ?? null,
        path: updatedPath,
        phase: phaseForNode(nextNode),
      };
    }

    case 'ACTION_FIXED':
      return getInitialState(state.lang);

    case 'TO_ESCALATE': {
      if (!state.tree) return state;
      const escNode = action.escalateNodeId
        ? state.tree.nodes.find((n) => n.id === action.escalateNodeId)
        : state.tree.nodes.find((n) => n.type === 'Escalate');
      return {
        ...state,
        phase: 'ESCALATE',
        currentNodeId: escNode?.id ?? state.currentNodeId,
        path:
          escNode && state.path[state.path.length - 1] !== escNode.id
            ? [...state.path, escNode.id]
            : state.path,
      };
    }

    case 'TO_TICKET':
      return { ...state, phase: 'TICKET', ticket: action.ticket };

    case 'UPDATE_TICKET_WARD': {
      if (!state.ticket) return state;
      return {
        ...state,
        ticket: { ...state.ticket, ward: action.ward || undefined },
      };
    }

    default:
      return state;
  }
}

function getProgressStepIndex(phase: FieldPhase): number {
  if (phase === 'SAFETY') return 1;
  if (phase === 'CHECK') return 2;
  if (phase === 'ACTION' || phase === 'ESCALATE' || phase === 'TICKET' || phase === 'NO_GUIDE') {
    return 3;
  }
  return 0;
}

export interface FieldModeProps {
  lang: LangCode;
  onLangChange: (lang: LangCode) => void;
  initialTranscript?: string;
  onBackToHome?: () => void;
}

export function FieldMode({
  lang,
  onLangChange,
  initialTranscript,
  onBackToHome,
}: FieldModeProps) {
  const trees = useTrees();
  const tickets = useTickets();
  const [state, dispatch] = useReducer(fieldReducer, lang, getInitialState);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (state.phase === 'IDLE' && state.lang !== lang) {
      dispatch({ type: 'SET_LANG', lang });
    }
  }, [lang, state.phase, state.lang]);

  const currentNode =
    state.tree && state.currentNodeId
      ? state.tree.nodes.find((n) => n.id === state.currentNodeId)
      : undefined;

  useEffect(() => {
    if (state.phase !== 'MATCHING') return;
    let cancelled = false;
    (async () => {
      const verified = trees.filter((tr) => tr.status === 'verified');
      const matched = await matchSymptom(state.symptomText, verified);
      if (cancelled) return;
      const found = matched.tree_id
        ? verified.find((tr) => tr.id === matched.tree_id) ?? null
        : null;
      dispatch({ type: 'MATCHED', tree: found });
    })();
    return () => {
      cancelled = true;
    };
  }, [state.phase, state.symptomText, trees]);

  useEffect(() => {
    if (state.phase !== 'NO_GUIDE') return;
    let cancelled = false;
    void speak(t('NO_GUIDE', state.lang), state.lang);
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const ticket = buildTicket({
        tree: null,
        path: [],
        symptom_text: state.symptomText,
        lang: state.lang,
        ward: extractWard(state.symptomText),
      });
      saveTicket(ticket);
      dispatch({ type: 'TO_TICKET', ticket });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state.phase, state.lang, state.symptomText]);

  useEffect(() => {
    if (state.phase === 'REPROMPT' && state.repromptReason) {
      void speak(t(state.repromptReason, state.lang), state.lang);
    } else if (state.phase === 'CONFIRM_NUMBER') {
      const formatted = state.confirmNumbers
        .map((n) => `${n.value}${n.unit ? ` ${n.unit}` : ''}`)
        .join(', ');
      void speak(t('CONFIRM_NUMBER', state.lang, { n: formatted }), state.lang);
    } else if (state.phase === 'PICK_LANG') {
      void speak(t('PICK_LANG', state.lang), state.lang);
    } else if (
      (state.phase === 'SAFETY' || state.phase === 'CHECK' || state.phase === 'ACTION') &&
      currentNode
    ) {
      const text = currentNode.i18n[state.lang] ?? currentNode.canonical_prompt;
      void speak(text, state.lang);
    }
  }, [state.phase, state.lang, state.repromptReason, state.confirmNumbers, currentNode]);

  useEffect(() => {
    if (state.phase !== 'ESCALATE') return;
    let cancelled = false;
    const nodeText = currentNode
      ? currentNode.i18n[state.lang] ?? currentNode.canonical_prompt
      : '';
    const hardStop = `${nodeText} ${t('HARD_STOP', state.lang)}`.trim();
    void speak(hardStop, state.lang);

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const ticket = buildTicket({
        tree: state.tree,
        path: state.path,
        symptom_text: state.symptomText,
        lang: state.lang,
        ward: extractWard(state.symptomText),
      });
      saveTicket(ticket);
      dispatch({ type: 'TO_TICKET', ticket });
    }, 900);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state.phase, state.tree, state.path, state.symptomText, state.lang, currentNode]);

  const handleListenResult = (res: ListenResult) => {
    const gateRes = gate(res);
    const detected = detectLangFromText(res.transcript);
    if (gateRes.ok && detected && state.phase === 'IDLE') {
      onLangChange(detected);
    }

    if (gateRes.ok && (state.phase === 'CHECK' || state.phase === 'SAFETY')) {
      const cls = classifyYesNoDone(res.transcript);
      if (state.phase === 'SAFETY' && cls === 'DONE' && currentNode?.next) {
        dispatch({ type: 'ADVANCE_NODE', nextId: currentNode.next });
        return;
      }
      if (state.phase === 'CHECK' && currentNode && (cls === 'YES' || cls === 'NO')) {
        const nextId = cls === 'YES' ? currentNode.yes_next : currentNode.no_next;
        if (nextId) {
          dispatch({
            type: 'ADVANCE_NODE',
            nextId,
            pathEntry: `${currentNode.id}:${cls}`,
          });
          return;
        }
      }
    }

    dispatch({ type: 'GOT_LISTEN', result: res, detected, gateRes });
  };

  useEffect(() => {
    if (initialTranscript && state.phase === 'IDLE') {
      const detected = detectLangFromText(initialTranscript) || lang;
      handleListenResult(listenTyped(initialTranscript, detected));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTranscript]);

  const handleCheckAnswer = (answer: 'YES' | 'NO') => {
    if (!currentNode) return;
    const nextId = answer === 'YES' ? currentNode.yes_next : currentNode.no_next;
    if (!nextId) {
      dispatch({ type: 'TO_ESCALATE' });
      return;
    }
    dispatch({
      type: 'ADVANCE_NODE',
      nextId,
      pathEntry: `${currentNode.id}:${answer}`,
    });
  };

  const handleViewTicketNow = () => {
    const ticket = buildTicket({
      tree: state.tree,
      path: state.path,
      symptom_text: state.symptomText,
      lang: state.lang,
      ward: extractWard(state.symptomText),
    });
    saveTicket(ticket);
    dispatch({ type: 'TO_TICKET', ticket });
  };

  const nodeDisplayText = currentNode
    ? currentNode.i18n[state.lang] ?? currentNode.canonical_prompt
    : '';

  const rootCanonicalSymptom = state.tree?.nodes.find((n) => n.id === state.tree?.root)
    ?.canonical_prompt;

  const progressSteps = [
    t('STEP_REPORT', state.lang),
    t('STEP_SAFETY', state.lang),
    t('STEP_CHECKS', state.lang),
    t('STEP_RESULT', state.lang),
  ];
  const activeStepIdx = getProgressStepIndex(state.phase);
  const verifiedTrees = trees.filter((tr) => tr.status === 'verified');

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Top Status & Tickets Strip */}
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="min-h-[56px] px-3.5 py-2 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-[16px] font-bold text-slate-800 shadow-sm"
            >
              ← Home
            </button>
          )}
          {state.detectedLang && (
            <span
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-teal-50 border border-teal-300 text-teal-900 text-[16px] font-bold shadow-sm"
              data-testid="detected-lang-badge"
            >
              <span className="w-2 h-2 rounded-full bg-teal-600" aria-hidden="true" />
              {LANG_NATIVE_LABELS[state.detectedLang]}
            </span>
          )}
          {state.tree ? (
            <span className="px-3.5 py-1.5 rounded-full bg-slate-900 text-white text-[16px] font-mono font-bold shadow-sm">
              {state.tree.device_id}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 text-[16px] font-semibold shadow-sm">
              <span className="w-2.5 h-2.5 rounded-full bg-green-500" aria-hidden="true" />
              {t(verifiedTrees.length === 1 ? 'GUIDES_READY_ONE' : 'GUIDES_READY_MANY', state.lang, {
                n: verifiedTrees.length,
              })}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen((o) => !o)}
          className="min-h-[56px] px-4 py-2 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-[16px] font-bold text-slate-900 shadow-sm transition-colors inline-flex items-center gap-2"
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
              d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z"
            />
          </svg>
          <span>{t('TICKETS_BTN', state.lang, { n: tickets.length })}</span>
        </button>
      </div>

      {/* Clinical Progress Strip */}
      {state.phase !== 'IDLE' && (
        <ol
          className="grid grid-cols-4 gap-1.5 clinical-card rounded-2xl p-1.5"
          aria-label="Troubleshooting progress"
        >
          {progressSteps.map((stepLabel, idx) => {
            const isCurrent = idx === activeStepIdx;
            const isPast = idx < activeStepIdx;
            return (
              <li
                key={stepLabel}
                className={clsx(
                  'rounded-xl py-2.5 px-1 text-center text-[16px] font-bold transition-all',
                  isCurrent
                    ? 'bg-teal-600 text-white shadow-sm'
                    : isPast
                      ? 'bg-teal-50 text-teal-800 border border-teal-200'
                      : 'bg-slate-50 text-slate-500'
                )}
              >
                {stepLabel}
              </li>
            );
          })}
        </ol>
      )}

      {/* Tickets Drawer */}
      {drawerOpen && (
        <div className="clinical-card rounded-3xl p-5 space-y-3 border-2 border-slate-300">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h3 className="text-lg font-extrabold text-slate-900">Past Maintenance Tickets</h3>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="min-h-[56px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[16px] text-slate-900 font-bold"
            >
              Close
            </button>
          </div>
          {tickets.length === 0 ? (
            <p className="text-[16px] text-slate-600 py-2">No tickets recorded yet.</p>
          ) : (
            <ul className="space-y-2.5 max-h-72 overflow-y-auto">
              {tickets.map((tk) => (
                <li
                  key={tk.ticket_id}
                  className="border border-slate-200 rounded-2xl p-3.5 text-[16px] flex items-center justify-between gap-2 bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="font-mono font-extrabold text-teal-800 truncate">{tk.ticket_id}</p>
                    <p className="text-slate-700 font-medium truncate">
                      {tk.device_id} · {tk.suspected_part ?? tk.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      dispatch({ type: 'TO_TICKET', ticket: tk });
                    }}
                    className="min-h-[56px] px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 font-bold text-slate-900 shrink-0 shadow-sm"
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {state.errorMsg && (
        <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-4 text-red-900 text-[16px] font-semibold">
          {state.errorMsg}
        </div>
      )}

      {state.phase === 'IDLE' && (
        <div className="space-y-5">
          <div className="clinical-card rounded-3xl p-5 sm:p-7 space-y-6">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[16px] font-bold">
                <span className="w-2 h-2 rounded-full bg-teal-600" aria-hidden="true" />
                {t('FIELD_BADGE', state.lang)}
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {t('DESCRIBE_ALARM', state.lang)}
              </h2>
              <p className="text-[16px] text-slate-600 max-w-lg mx-auto">
                {t('FIELD_SUBTITLE', state.lang)}
              </p>
            </div>

            <PushToTalk
              lang={state.lang}
              label={t('DESCRIBE_ALARM', state.lang)}
              onResult={handleListenResult}
              onError={(err) => dispatch({ type: 'SET_ERROR', message: err.message })}
            />

            <div className="border-t border-slate-200 pt-5 space-y-3">
              <p className="text-[16px] text-slate-700 font-bold text-center">
                {t('QUICK_SAMPLES', state.lang)}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleListenResult(listenTyped(SAMPLE_NURSE_TAMIL, 'ta'))}
                  className="min-h-[56px] rounded-2xl border-2 border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-teal-950 font-bold px-4 py-3 text-[16px] transition-colors shadow-sm"
                >
                  Sample: Tamil nurse
                </button>
                <button
                  type="button"
                  onClick={() => handleListenResult(listenTyped(SAMPLE_NURSE_HINDI, 'hi'))}
                  className="min-h-[56px] rounded-2xl border-2 border-teal-200 bg-teal-50/70 hover:bg-teal-100 text-teal-950 font-bold px-4 py-3 text-[16px] transition-colors shadow-sm"
                >
                  Sample: Hindi nurse
                </button>
              </div>
            </div>
          </div>

          {/* Local Verified Guide Inventory */}
          {verifiedTrees.length > 0 && (
            <div className="clinical-card rounded-3xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-extrabold text-slate-900">
                  {t('LOADED_GUIDES', state.lang)}
                </h3>
                <span className="px-3 py-0.5 rounded-full bg-green-100 text-green-900 border border-green-300 text-[16px] font-bold whitespace-nowrap shrink-0">
                  {t('LOCAL_DB_BADGE', state.lang)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {verifiedTrees.map((vt) => {
                  const rootNode = vt.nodes.find((n) => n.id === vt.root);
                  const rootPrompt =
                    rootNode?.i18n[state.lang] ?? rootNode?.canonical_prompt ?? '';
                  return (
                    <div
                      key={vt.id}
                      className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="font-mono font-bold text-teal-800 text-[16px]">
                          {vt.device_id}
                        </p>
                        <p className="font-bold text-slate-900 leading-snug">{vt.device_name}</p>
                        {rootPrompt && (
                          <p className="text-[16px] text-slate-700 leading-snug">{rootPrompt}</p>
                        )}
                        <p className="text-[16px] text-slate-500">
                          {t('VERIFIED_STEPS', state.lang, { n: vt.nodes.length })}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-green-100 text-green-900 text-[16px] font-bold shrink-0">
                        {t('VERIFIED_BADGE', state.lang)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {state.phase === 'REPROMPT' && (
        <div
          className="rounded-3xl bg-amber-50 border-2 border-amber-500 p-6 space-y-5 shadow-md"
          data-testid="reprompt-card"
        >
          <div className="flex items-center gap-2.5 text-amber-950 font-extrabold uppercase text-[16px]">
            <svg
              className="w-6 h-6 text-amber-600 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.3}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
              />
            </svg>
            <span>Audio Quality Gate</span>
          </div>
          <p className="text-xl font-extrabold text-amber-950 leading-snug">
            {t(state.repromptReason === 'NOISE' ? 'NOISE' : 'LOW_CONF', state.lang)}
          </p>
          <PushToTalk
            lang={state.lang}
            label="Retry mic"
            onResult={handleListenResult}
            onError={(err) => dispatch({ type: 'SET_ERROR', message: err.message })}
          />
          {state.returnToPhase === 'CHECK' && currentNode && (
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                aria-label="YES"
                onClick={() => handleCheckAnswer('YES')}
                className="min-h-[80px] rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-xl sm:text-2xl shadow-sm"
              >
                {t('YES_BTN', state.lang)}
              </button>
              <button
                type="button"
                aria-label="NO"
                onClick={() => handleCheckAnswer('NO')}
                className="min-h-[80px] rounded-2xl bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xl sm:text-2xl shadow-sm"
              >
                {t('NO_BTN', state.lang)}
              </button>
            </div>
          )}
        </div>
      )}

      {state.phase === 'CONFIRM_NUMBER' && (
        <div
          className="rounded-3xl bg-amber-50 border-2 border-amber-500 p-6 space-y-5 text-center shadow-md"
          data-testid="number-confirm-card"
        >
          <span className="inline-block px-4 py-1 rounded-full bg-amber-200 text-amber-950 font-extrabold text-[16px]">
            Mandatory Number Readback
          </span>
          <p className="text-xl font-extrabold text-amber-950">
            {t('CONFIRM_NUMBER', state.lang, {
              n: state.confirmNumbers
                .map((n) => `${n.value}${n.unit ? ` ${n.unit}` : ''}`)
                .join(', '),
            })}
          </p>
          <div className="rounded-2xl bg-white border-2 border-amber-300 py-5 px-4 text-4xl font-mono font-extrabold text-slate-900 shadow-inner">
            {state.confirmNumbers
              .map((n) => `${n.value}${n.unit ? ` ${n.unit}` : ''}`)
              .join(', ')}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              aria-label="YES"
              onClick={() => dispatch({ type: 'CONFIRM_NUM_YES' })}
              className="min-h-[80px] rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-xl sm:text-2xl shadow-sm"
            >
              {t('YES_BTN', state.lang)}
            </button>
            <button
              type="button"
              aria-label="NO"
              onClick={() => dispatch({ type: 'CONFIRM_NUM_NO' })}
              className="min-h-[80px] rounded-2xl bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xl sm:text-2xl shadow-sm"
            >
              {t('NO_BTN', state.lang)}
            </button>
          </div>
        </div>
      )}

      {state.phase === 'PICK_LANG' && (
        <div className="clinical-card rounded-3xl border-2 border-teal-500 p-6 space-y-4 text-center">
          <p className="text-xl font-extrabold text-slate-900">{t('PICK_LANG', state.lang)}</p>
          <div className="flex justify-center">
            <LangPicker
              value={state.lang}
              onChange={(picked) => {
                onLangChange(picked);
                dispatch({ type: 'PICKED_LANG', lang: picked });
              }}
            />
          </div>
        </div>
      )}

      {state.phase === 'MATCHING' && (
        <div className="clinical-card rounded-3xl p-8 text-center space-y-3">
          <div className="inline-block w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xl font-extrabold text-slate-900">{t('MATCHING_GUIDE', state.lang)}</p>
        </div>
      )}

      {state.phase === 'NO_GUIDE' && (
        <div className="rounded-3xl bg-amber-50 border-2 border-amber-500 p-6 text-center space-y-2 shadow-md">
          <p className="text-xl font-extrabold text-amber-950">{t('NO_GUIDE', state.lang)}</p>
        </div>
      )}

      {state.phase === 'SAFETY' && currentNode && (
        <div
          className="rounded-3xl bg-gradient-to-br from-red-600 via-red-600 to-rose-700 text-white p-6 sm:p-7 space-y-5 shadow-xl border-2 border-red-700"
          data-testid="safety-banner"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-red-900/70 border border-red-300/60 uppercase tracking-wide font-extrabold text-[16px]">
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.4}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                />
              </svg>
              {t('SAFETY_HEADER', state.lang)}
            </span>
          </div>

          <p className="text-2xl sm:text-3xl font-extrabold leading-snug">{nodeDisplayText}</p>

          {currentNode.audio_clip_id && (
            <button
              type="button"
              aria-label="Play Engineer's Voice"
              onClick={() => void playClip(currentNode.audio_clip_id!)}
              className="w-full min-h-[56px] rounded-2xl bg-red-900/60 hover:bg-red-900/80 border-2 border-red-200/70 font-bold text-white px-4 py-3 flex items-center justify-center gap-2.5 shadow-sm transition-colors"
            >
              <svg
                className="w-6 h-6 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z"
                />
              </svg>
              <span>{t('PLAY_VOICE_BTN', state.lang)}</span>
            </button>
          )}

          <p className="text-[16px] text-red-100 font-semibold">{t('SAY_DONE', state.lang)}</p>

          <button
            type="button"
            aria-label="Done"
            onClick={() => {
              if (currentNode.next) {
                dispatch({ type: 'ADVANCE_NODE', nextId: currentNode.next });
              }
            }}
            className="w-full min-h-[64px] rounded-2xl bg-white hover:bg-red-50 text-red-700 font-extrabold text-xl shadow-lg transition-colors"
          >
            {t('DONE_BTN', state.lang)}
          </button>

          <div className="bg-white/95 text-slate-900 rounded-2xl p-3 shadow-inner">
            <PushToTalk
              compact
              lang={state.lang}
              label={t('OR_SAY_DONE', state.lang)}
              onResult={handleListenResult}
            />
          </div>
        </div>
      )}

      {state.phase === 'CHECK' && currentNode && (
        <div
          className="clinical-card rounded-3xl border-2 border-teal-600 p-5 sm:p-7 space-y-6"
          data-testid="check-card"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-900 font-extrabold text-[16px]">
              <span className="w-2.5 h-2.5 rounded-full bg-teal-600" aria-hidden="true" />
              {t('DIAGNOSTIC_CHECK', state.lang)}
            </span>
            {currentNode.threshold && (
              <span className="px-3.5 py-1 rounded-full bg-slate-900 text-white font-mono font-bold text-[16px]">
                {currentNode.threshold.op} {currentNode.threshold.value} {currentNode.threshold.unit}
              </span>
            )}
          </div>

          <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug">
            {nodeDisplayText}
          </p>

          {currentNode.audio_clip_id && (
            <button
              type="button"
              aria-label="Play Engineer's Voice"
              onClick={() => void playClip(currentNode.audio_clip_id!)}
              className="w-full min-h-[56px] rounded-2xl bg-teal-50 hover:bg-teal-100 border-2 border-teal-300 font-bold text-teal-950 px-4 py-3 flex items-center justify-center gap-2.5 transition-colors shadow-sm"
            >
              <svg
                className="w-6 h-6 text-teal-700 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z"
                />
              </svg>
              <span>{t('PLAY_VOICE_BTN', state.lang)}</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-3.5">
            <button
              type="button"
              aria-label="YES"
              onClick={() => handleCheckAnswer('YES')}
              className="min-h-[80px] rounded-2xl bg-gradient-to-br from-teal-500 to-teal-700 hover:from-teal-600 hover:to-teal-800 active:scale-[0.99] text-white font-extrabold text-xl sm:text-2xl shadow-md shadow-teal-600/20 transition-all"
            >
              {t('YES_BTN', state.lang)}
            </button>
            <button
              type="button"
              aria-label="NO"
              onClick={() => handleCheckAnswer('NO')}
              className="min-h-[80px] rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 hover:from-slate-900 hover:to-black active:scale-[0.99] text-white font-extrabold text-xl sm:text-2xl shadow-md transition-all"
            >
              {t('NO_BTN', state.lang)}
            </button>
          </div>

          <div className="pt-3 border-t border-slate-200">
            <PushToTalk
              compact
              lang={state.lang}
              label={t('OR_ANSWER_VOICE', state.lang)}
              onResult={handleListenResult}
            />
          </div>
        </div>
      )}

      {state.phase === 'ACTION' && currentNode && (
        <div
          className="rounded-3xl bg-gradient-to-b from-green-50 to-white border-2 border-green-600 p-5 sm:p-7 space-y-5 shadow-md"
          data-testid="action-card"
        >
          <span className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-green-600 text-white font-extrabold text-[16px]">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
            {t('ACTION_HEADER', state.lang)}
          </span>
          <p className="text-2xl font-extrabold text-slate-900 leading-snug">{nodeDisplayText}</p>

          {currentNode.audio_clip_id && (
            <button
              type="button"
              aria-label="Play Engineer's Voice"
              onClick={() => void playClip(currentNode.audio_clip_id!)}
              className="w-full min-h-[56px] rounded-2xl bg-white hover:bg-green-100 border-2 border-green-300 font-bold text-slate-900 px-4 py-2.5 flex items-center justify-center gap-2"
            >
              <svg
                className="w-6 h-6 text-green-700"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.2}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z"
                />
              </svg>
              <span>{t('PLAY_VOICE_BTN', state.lang)}</span>
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => dispatch({ type: 'ACTION_FIXED' })}
              className="min-h-[64px] rounded-2xl bg-green-600 hover:bg-green-700 text-white font-extrabold text-lg shadow-sm"
            >
              {t('FIXED_BTN', state.lang)}
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'TO_ESCALATE' })}
              className="min-h-[64px] rounded-2xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-lg shadow-sm"
            >
              {t('STILL_BROKEN_BTN', state.lang)}
            </button>
          </div>
        </div>
      )}

      {state.phase === 'ESCALATE' && (
        <div
          className="rounded-3xl bg-gradient-to-br from-red-600 via-red-600 to-rose-800 text-white p-6 sm:p-7 space-y-5 shadow-xl border-2 border-red-800"
          data-testid="escalate-stop"
        >
          <span className="inline-flex items-center gap-2 text-[16px] uppercase tracking-wider font-extrabold bg-red-900/70 border border-red-300/50 px-4 py-1.5 rounded-full">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.4}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
              />
            </svg>
            {t('ESCALATE_HEADER', state.lang)}
          </span>
          <p className="text-2xl sm:text-3xl font-extrabold leading-snug">{nodeDisplayText}</p>
          <p className="text-xl font-bold bg-red-900/70 border border-red-400/60 rounded-2xl p-4">
            {t('HARD_STOP', state.lang)}
          </p>
          <button
            type="button"
            onClick={handleViewTicketNow}
            className="w-full min-h-[64px] rounded-2xl bg-white hover:bg-red-50 text-red-700 font-extrabold text-lg shadow-lg"
          >
            {t('VIEW_TICKET_BTN', state.lang)}
          </button>
        </div>
      )}

      {state.phase === 'TICKET' && state.ticket && (
        <div className="space-y-4">
          {state.ticket.reason === 'ESCALATE_NODE' && (
            <div className="rounded-2xl bg-red-600 text-white p-4 font-extrabold shadow-sm border border-red-700 flex items-center gap-2.5">
              <svg
                className="w-6 h-6 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.4}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                />
              </svg>
              <span>{t('HARD_STOP', state.lang)}</span>
            </div>
          )}
          <TicketView
            ticket={state.ticket}
            canonicalSymptom={rootCanonicalSymptom}
            onUpdateWard={(ward) => {
              dispatch({ type: 'UPDATE_TICKET_WARD', ward });
              saveTicket({ ...state.ticket!, ward: ward || undefined });
            }}
            onNewCase={() => dispatch({ type: 'RESET', lang })}
          />
        </div>
      )}
    </div>
  );
}
