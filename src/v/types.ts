// What the app needs from V's storage. Two implementations: demo (this browser only, with a clearly labelled
// imitation instead of AI) and live (Supabase + /api/v). The couple's own chat is not part of this at all.
import type { VLook } from '../art/vAvatar';

export type HistoryDays = 1 | 7 | 30 | 90;

export interface VSettings { enabled: boolean; consent_at: string | null; history_days: HistoryDays; look: VLook | null }
export interface VCrew { look: VLook | null; history_days: HistoryDays; updated_by: string | null }
export interface VShared { agreed: string[]; on: boolean }

export interface VThread {
  id: string;
  kind: 'personal' | 'shared';
  owner: string | null;
  crew_id: string | null;
  title: string;
  created_at: string;
  last_at: string;
}

export interface VReminderCard { type: 'reminder'; for: string; text: string; due_at: string; local: string }

export interface VMsg {
  id: string;
  thread_id: string;
  role: 'user' | 'v';
  author: string | null;
  body: string;
  to_v: boolean;
  card: VReminderCard | null;
  status: 'done' | 'stopped' | 'error';
  created_at: string;
  /** demo only: written by the imitation, never by an AI */
  imitation?: boolean;
}

export interface VReminder { id: string; message_id: string | null; text: string; due_at: string; sent_at: string | null; cancelled_at: string | null }

export type AskResult =
  | { ok: true; id: string | null; status: 'done' | 'stopped'; card: VReminderCard | null; nearCap: boolean }
  | { ok: false; code: string };

export interface VBackend {
  /** true: nothing leaves this browser and replies are an imitation */
  demo: boolean;
  settings(): Promise<VSettings>;
  saveSettings(patch: Partial<Pick<VSettings, 'enabled' | 'history_days' | 'look'>> & { consent?: boolean }): Promise<void>;
  crew(): Promise<VCrew | null>;
  saveCrew(patch: Partial<Pick<VCrew, 'look' | 'history_days'>>): Promise<void>;
  shared(): Promise<VShared>;
  setSharedConsent(on: boolean): Promise<void>;
  threads(): Promise<VThread[]>;
  newThread(kind: 'personal' | 'shared'): Promise<VThread>;
  deleteThread(id: string): Promise<void>;
  messages(threadId: string): Promise<VMsg[]>;
  send(threadId: string, body: string, toV: boolean): Promise<VMsg>;
  /** Ask V to answer the latest message (or give another version). Text arrives in pieces through onDelta. */
  ask(threadId: string, o: { regenerate?: boolean; lang: string }, onDelta: (text: string) => void, signal: AbortSignal): Promise<AskResult>;
  reminders(): Promise<VReminder[]>;
  confirmReminder(m: VMsg): Promise<void>;
  cancelReminder(id: string): Promise<void>;
  /** live changes in V's tables (the partner writing in the shared talk) */
  subscribe(on: () => void): () => void;
  /** whether V can answer here at all (the server has a provider and key); the phone hides V otherwise */
  available(): Promise<boolean>;
  /** Everything of mine: my talks, reminders, settings and my agreement to the shared talk. */
  deleteAll(): Promise<void>;
}
