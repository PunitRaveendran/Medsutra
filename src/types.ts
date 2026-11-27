export type LangCode = 'en' | 'hi' | 'ta' | 'te' | 'bn' | 'mr' | 'gu' | 'kn' | 'ml' | 'pa' | 'or' | 'ur';

export const BCP47: Record<LangCode, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  pa: 'pa-IN',
  or: 'or-IN',
  ur: 'ur-IN',
};

export type NodeType = 'Symptom' | 'SafetyLockout' | 'Check' | 'Action' | 'Escalate';

export interface Threshold {
  value: number;
  unit: string;
  op: '<' | '<=' | '>' | '>=';
}

export interface FTNode {
  id: string;
  type: NodeType;
  canonical_prompt: string;
  i18n: Partial<Record<LangCode, string>>;
  yes_next?: string;
  no_next?: string;
  next?: string;
  threshold?: Threshold;
  suspected_part?: string;
  audio_clip_id?: string;
  audio_clip_label?: string;
  status: 'draft' | 'verified';
}

export interface FaultTree {
  id: string;
  device_id: string;
  device_name: string;
  symptom_ids: string[];
  synonyms: string[];
  root: string;
  nodes: FTNode[];
  status: 'draft' | 'verified';
  updated_at: string;
}

export type GapKind =
  | 'MISSING_SAFETY_LOCKOUT'
  | 'MISSING_YES_BRANCH'
  | 'MISSING_NO_BRANCH'
  | 'DANGLING_REF'
  | 'CYCLE'
  | 'UNREACHABLE';

export interface Gap {
  kind: GapKind;
  node_id?: string;
  message_en: string;
}

export interface ListenResult {
  transcript: string;
  stt_confidence: number | null;
  lang: LangCode;
  rms_db: number;
  source: 'mic' | 'typed' | 'sample';
}

export interface GateResult {
  ok: boolean;
  reason?: 'NOISE' | 'LOW_CONFIDENCE' | 'EMPTY' | 'NUMBER_NEEDS_CONFIRM';
  numbers?: { value: number; unit: string }[];
}

export interface Ticket {
  ticket_id: string;
  created_at: string;
  device_id: string;
  ward?: string;
  symptom: string;
  checks_ruled_out: string[];
  suspected_part: string | null;
  reason: 'ESCALATE_NODE' | 'NO_VERIFIED_GUIDE';
  reporter_lang: LangCode;
}
