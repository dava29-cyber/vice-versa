// Messages written while there is no connection: kept on the phone (with the client_id that stops a resend from
// landing twice), shown at once with a clock, and sent when the connection comes back or the chat opens again.
import { useCallback, useEffect, useRef, useState } from 'react';
import { backend } from '../../backend';
import type { NewChat } from '../../backend/types';
import type { ChatMessage } from '../../game/types';
import { isNetworkError } from '../../lib/errors';

const OUTBOX = 'vv-chat-outbox';
export type OutItem = NewChat & { user: string; created_at: string; failed?: boolean };

const readAll = (): OutItem[] => {
  try { return JSON.parse(localStorage.getItem(OUTBOX) ?? '[]') as OutItem[]; } catch { return []; }
};
// two demo tabs share this storage: each person keeps to their own items
const writeMine = (me: string, mine: OutItem[]) => {
  try { localStorage.setItem(OUTBOX, JSON.stringify([...readAll().filter((x) => x.user !== me), ...mine])); } catch { /* storage full */ }
};

export const newClientId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/** What the list shows for a message still on its way. */
export function outToMessage(o: OutItem, crewId: string): ChatMessage {
  return {
    id: 'out:' + o.client_id, crew_id: crewId, sender: o.user, body: o.body ?? '', media: o.media ?? null, media_kind: o.media_kind ?? null,
    media_w: o.media_w ?? null, media_h: o.media_h ?? null, reply_to: o.reply_to ?? null, card_type: o.card_type ?? null,
    card_id: o.card_id ?? null, system: null, client_id: o.client_id, created_at: o.created_at, edited_at: null, deleted_at: null,
  };
}

export function useOutbox(me: string, onSent: (m: ChatMessage) => void, onError: (e: unknown) => void) {
  const [items, setItems] = useState<OutItem[]>(() => readAll().filter((x) => x.user === me));
  const itemsRef = useRef(items);
  const inFlight = useRef(new Set<string>());
  const sent = useRef(onSent);
  sent.current = onSent;
  const failed = useRef(onError);
  failed.current = onError;

  const save = useCallback((next: OutItem[]) => {
    itemsRef.current = next;
    setItems(next);
    writeMine(me, next);
  }, [me]);

  const attempt = useCallback(async (o: OutItem) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return; // waits for the connection
    if (inFlight.current.has(o.client_id)) return;
    inFlight.current.add(o.client_id);
    try {
      const { user: _u, created_at: _c, failed: _f, ...plain } = o;
      const m = await backend.sendChat(plain);
      save(itemsRef.current.filter((x) => x.client_id !== o.client_id));
      sent.current(m);
    } catch (e) {
      // lost on the way: it stays with its clock and goes again with the connection
      if (navigator.onLine === false || isNetworkError(e)) return;
      save(itemsRef.current.map((x) => (x.client_id === o.client_id ? { ...x, failed: true } : x)));
      failed.current(e);
    } finally {
      inFlight.current.delete(o.client_id);
    }
  }, [save]);

  const flush = useCallback(() => {
    for (const o of itemsRef.current) if (!o.failed) void attempt(o);
  }, [attempt]);

  useEffect(() => {
    flush(); // whatever waited since last time
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [flush]);

  const send = useCallback((m: Omit<NewChat, 'client_id'>) => {
    const o: OutItem = { ...m, client_id: newClientId(), user: me, created_at: new Date().toISOString() };
    save([...itemsRef.current, o]);
    void attempt(o);
  }, [me, save, attempt]);

  const retry = useCallback((clientId: string) => {
    const next = itemsRef.current.map((x) => (x.client_id === clientId ? { ...x, failed: false } : x));
    save(next);
    const o = next.find((x) => x.client_id === clientId);
    if (o) void attempt(o);
  }, [save, attempt]);

  /** The message arrived some other way (the list already has it): it leaves the outbox. */
  const settle = useCallback((clientIds: Set<string>) => {
    if (itemsRef.current.some((x) => clientIds.has(x.client_id) && !inFlight.current.has(x.client_id))) {
      save(itemsRef.current.filter((x) => !clientIds.has(x.client_id) || inFlight.current.has(x.client_id)));
    }
  }, [save]);

  return { items, send, retry, settle };
}
