import type { FaultTree, Gap, GateResult, LangCode, ListenResult, Ticket } from './types';

export interface VoiceAPI {
  listen(opts: { lang: LangCode; onInterim?: (t: string) => void }): Promise<ListenResult>;
  stopListening(): void;
  recordClip(maxMs?: number): Promise<{ clip_id: string }>;
  playClip(clip_id: string): Promise<void>;
  speak(text: string, lang: LangCode): Promise<{ spoken: boolean; reason?: string }>;
  hasVoice(lang: LangCode): boolean;
  detectLangFromText(text: string): LangCode | null;
}

export interface EngineAPI {
  compileTranscript(text: string, existing: FaultTree | null): Promise<FaultTree>;
  validate(tree: FaultTree): Gap[]; // MUST be pure + synchronous
  gapToQuestion(gap: Gap, lang: LangCode): Promise<string>;
  applyAnswer(tree: FaultTree, gap: Gap, answer: string): Promise<FaultTree>;
  verifyTree(tree: FaultTree, langs: LangCode[]): Promise<FaultTree>; // fills i18n, sets verified
  matchSymptom(text: string, trees: FaultTree[]): Promise<{ tree_id: string | null; confidence: number }>;
  extractNumbers(text: string): { value: number; unit: string }[];
  gate(r: ListenResult): GateResult;
  buildTicket(args: {
    tree: FaultTree | null;
    path: string[];
    symptom_text: string;
    lang: LangCode;
    ward?: string;
  }): Ticket;
}
