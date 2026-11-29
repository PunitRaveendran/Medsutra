import { useEffect, useState } from 'react';
import { APP_SECRET_KEY, getApiUrl } from '../config/api';
import { SEEDED_TREES } from '../fixtures/seedTrees';
import type { FaultTree, LangCode, Ticket } from '../types';

const TREES_KEY = 'medsutra.trees.v1';
const SEED_VERSION_KEY = 'medsutra.seed_version.v1';
const CURRENT_SEED_VERSION = '2026-11-30-kb12';
const TICKETS_KEY = 'medsutra.tickets.v1';
const TAB_KEY = 'medsutra.tab.v1';
const LANG_KEY = 'medsutra.lang.v1';
const BME_SESSION_KEY = 'medsutra.bme_session.v1';
const AUDIT_KEY = 'medsutra.audit.v1';

const TREES_EVENT = 'medsutra:trees';
const TICKETS_EVENT = 'medsutra:tickets';
const SESSION_EVENT = 'medsutra:bme_session';
const AUDIT_EVENT = 'medsutra:audit';

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function mergeSeedTrees(existing: FaultTree[]): FaultTree[] {
  const seedById = new Map(SEEDED_TREES.map((t) => [t.id, t]));
  // Keep user-created trees intact, refresh seeded ones (e.g. new i18n keys) and append newly added seeded devices
  const refreshed = existing.map((t) => seedById.get(t.id) ?? t);
  const existingIds = new Set(existing.map((t) => t.id));
  const missing = SEEDED_TREES.filter((t) => !existingIds.has(t.id));
  return [...refreshed, ...missing];
}

function ensureSeeded(): void {
  if (!canUseStorage()) return;
  const raw = window.localStorage.getItem(TREES_KEY);
  const version = window.localStorage.getItem(SEED_VERSION_KEY);

  if (raw === null) {
    window.localStorage.setItem(TREES_KEY, JSON.stringify(SEEDED_TREES));
    window.localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
    return;
  }

  if (version !== CURRENT_SEED_VERSION) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const merged = mergeSeedTrees(parsed as FaultTree[]);
        window.localStorage.setItem(TREES_KEY, JSON.stringify(merged));
      }
    } catch {
      window.localStorage.setItem(TREES_KEY, JSON.stringify(SEEDED_TREES));
    }
    window.localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
  }
}

export function loadTrees(): FaultTree[] {
  if (!canUseStorage()) return SEEDED_TREES;
  ensureSeeded();
  try {
    const raw = window.localStorage.getItem(TREES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FaultTree[]) : [];
  } catch {
    return [];
  }
}

export function saveTree(tree: FaultTree): void {
  if (!canUseStorage()) return;
  const trees = loadTrees();
  const idx = trees.findIndex((t) => t.id === tree.id);
  const next = idx >= 0 ? trees.map((t, i) => (i === idx ? tree : t)) : [...trees, tree];
  window.localStorage.setItem(TREES_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(TREES_EVENT));
}

export function getTree(id: string): FaultTree | undefined {
  return loadTrees().find((t) => t.id === id);
}

export function deleteTree(id: string): void {
  if (!canUseStorage()) return;
  const next = loadTrees().filter((t) => t.id !== id);
  window.localStorage.setItem(TREES_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(TREES_EVENT));
}

export function resetDemoData(): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(TREES_KEY, JSON.stringify(SEEDED_TREES));
  window.localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
  window.localStorage.setItem(TICKETS_KEY, JSON.stringify([]));
  window.dispatchEvent(new CustomEvent(TREES_EVENT));
  window.dispatchEvent(new CustomEvent(TICKETS_EVENT));
}

export function clearTreesForTest(): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(TREES_KEY, JSON.stringify([]));
  window.dispatchEvent(new CustomEvent(TREES_EVENT));
}

export function useTrees(): FaultTree[] {
  const [trees, setTrees] = useState<FaultTree[]>(() => loadTrees());

  useEffect(() => {
    const refresh = () => setTrees(loadTrees());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === TREES_KEY) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(TREES_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(TREES_EVENT, refresh);
    };
  }, []);

  return trees;
}

export function loadTickets(): Ticket[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(TICKETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Ticket[]) : [];
  } catch {
    return [];
  }
}

export function saveTicket(ticket: Ticket): void {
  if (!canUseStorage()) return;
  const tickets = loadTickets();
  const next = [ticket, ...tickets.filter((t) => t.ticket_id !== ticket.ticket_id)];
  window.localStorage.setItem(TICKETS_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(TICKETS_EVENT));
}

export function useTickets(): Ticket[] {
  const [tickets, setTickets] = useState<Ticket[]>(() => loadTickets());

  useEffect(() => {
    const refresh = () => setTickets(loadTickets());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === TICKETS_KEY) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(TICKETS_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(TICKETS_EVENT, refresh);
    };
  }, []);

  return tickets;
}

export type AppTab = 'mobile' | 'capture' | 'field';

export function loadSavedTab(): AppTab {
  if (!canUseStorage()) return 'field';
  const v = window.localStorage.getItem(TAB_KEY);
  if (v === 'mobile' || v === 'capture' || v === 'field') return v;
  return 'field';
}

export function saveTab(tab: AppTab): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(TAB_KEY, tab);
}

export function loadSavedLang(): LangCode {
  if (!canUseStorage()) return 'en';
  const v = window.localStorage.getItem(LANG_KEY);
  const valid: LangCode[] = ['en', 'hi', 'ta', 'te', 'bn', 'mr', 'gu', 'kn', 'ml', 'pa', 'or', 'ur'];
  return valid.includes(v as LangCode) ? (v as LangCode) : 'en';
}

export function saveLang(lang: LangCode): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(LANG_KEY, lang);
}

export type UserRole = 'nurse' | 'bme';

export interface BmeSession {
  role: UserRole;
  engineerId?: string;
  unlockedAt?: string;
}

export interface TreeApprovalInfo {
  approved_by: string;
  approved_at: string;
}

function canUseSessionStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined';
}

export function loadBmeSession(): BmeSession {
  if (!canUseSessionStorage()) return { role: 'nurse' };
  try {
    const raw = window.sessionStorage.getItem(BME_SESSION_KEY);
    if (!raw) return { role: 'nurse' };
    const parsed = JSON.parse(raw) as Partial<BmeSession>;
    if (parsed.role === 'bme') {
      return {
        role: 'bme',
        engineerId: parsed.engineerId || 'BME-01',
        unlockedAt: parsed.unlockedAt,
      };
    }
    return { role: 'nurse' };
  } catch {
    return { role: 'nurse' };
  }
}

export function setBmeSession(session: BmeSession): void {
  if (!canUseSessionStorage()) return;
  if (session.role === 'nurse') {
    window.sessionStorage.removeItem(BME_SESSION_KEY);
  } else {
    window.sessionStorage.setItem(BME_SESSION_KEY, JSON.stringify(session));
  }
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function lockNurseKiosk(): void {
  setBmeSession({ role: 'nurse' });
}

export async function verifyBmePin(pin: string, engineerId?: string): Promise<BmeSession> {
  const res = await fetch(getApiUrl('/api/auth'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-App-Key': APP_SECRET_KEY,
    },
    body: JSON.stringify({ pin, engineer_id: engineerId }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    role?: UserRole;
    engineer_id?: string;
    unlocked_at?: string;
    error?: string;
  };

  if (!res.ok || !data.ok || data.role !== 'bme') {
    throw new Error(data.error || 'Invalid Biomedical Engineer PIN');
  }

  const next: BmeSession = {
    role: 'bme',
    engineerId: data.engineer_id || 'BME-01',
    unlockedAt: data.unlocked_at || new Date().toISOString(),
  };
  setBmeSession(next);
  return next;
}

export function useBmeSession(): BmeSession {
  const [session, setSession] = useState<BmeSession>(() => loadBmeSession());

  useEffect(() => {
    const refresh = () => setSession(loadBmeSession());
    window.addEventListener(SESSION_EVENT, refresh);
    return () => window.removeEventListener(SESSION_EVENT, refresh);
  }, []);

  return session;
}

export function loadTreeApprovals(): Record<string, TreeApprovalInfo> {
  if (!canUseStorage()) return {};
  try {
    const raw = window.localStorage.getItem(AUDIT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, TreeApprovalInfo>) : {};
  } catch {
    return {};
  }
}

export function recordTreeApproval(treeId: string, engineerId: string): void {
  if (!canUseStorage()) return;
  const current = loadTreeApprovals();
  current[treeId] = {
    approved_by: engineerId || 'BME-01',
    approved_at: new Date().toISOString(),
  };
  window.localStorage.setItem(AUDIT_KEY, JSON.stringify(current));
  window.dispatchEvent(new CustomEvent(AUDIT_EVENT));
}

export function useTreeApprovals(): Record<string, TreeApprovalInfo> {
  const [approvals, setApprovals] = useState<Record<string, TreeApprovalInfo>>(() =>
    loadTreeApprovals()
  );

  useEffect(() => {
    const refresh = () => setApprovals(loadTreeApprovals());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === AUDIT_KEY) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(AUDIT_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(AUDIT_EVENT, refresh);
    };
  }, []);

  return approvals;
}
