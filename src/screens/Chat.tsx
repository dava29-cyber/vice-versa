// The couple's chat, on the whole screen. Loaded apart from the rest of the app, 50 messages at a time (more as
// you scroll up), kept live by the store's chat connection. Read marks move when the bottom is in view; while the
// chat is on screen the phone says so every 20 s, which keeps the partner's messages from also sending a push.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { backend } from '../backend';
import { fill, useT, type Dict } from '../i18n';
import { capFirst, fmtDate } from '../i18n/format';
import { friendlyError } from '../lib/errors';
import { layoutChat, mergeMessages, seenBy } from '../game/chat';
import type { ChatMessage, ChatReaction, ChatRead, World } from '../game/types';
import { Bubble } from './chat/Bubble';
import { Composer } from './chat/Composer';
import { outToMessage, useOutbox } from './chat/outbox';

const PAGE = 50;
const TYPING_MS = 5000;

function dayLabel(t: Dict, day: string): string {
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  if (day === key(now)) return t.chat.today;
  if (day === key(new Date(now.getTime() - 86_400_000))) return t.chat.yesterday;
  return capFirst(fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric', ...(day.slice(0, 4) !== String(now.getFullYear()) ? { year: 'numeric' } : {}) }));
}

/** A line the app wrote into the chat: a date invitation and its answer. */
function systemText(t: Dict, m: ChatMessage, w: World, me: string, nameOf: (id: string | null) => string): string {
  const title = w.events.find((e) => e.id === m.card_id)?.title;
  if (!title) return t.activity.gone;
  const mine = m.sender === me;
  const other = nameOf(mine ? w.profiles.find((p) => p.id !== me && p.crew_id === w.crew.id)?.id ?? null : m.sender);
  const key = m.system === 'date.invited' ? (mine ? 'invitedMine' : 'invited') : m.system === 'date.yes' ? (mine ? 'yesMine' : 'yes') : (mine ? 'noMine' : 'no');
  const text = fill(t.chat.sys[key], { name: other, title });
  return m.system === 'date.no' && m.body ? `${text} — ${m.body}` : text;
}

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}

export function Chat() {
  const t = useT();
  const s = useStore();
  const w = s.world;
  const me = s.me?.id ?? '';
  const partner = s.partner;
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [reads, setReads] = useState<ChatRead[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [older, setOlder] = useState<'idle' | 'loading' | 'done'>('idle');
  const [typingAt, setTypingAt] = useState(0);
  const now = useNow(1000);
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const keepFromBottom = useRef<number | null>(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  const lastMarked = useRef('');

  const close = useCallback(() => s.openChat(false), [s]);

  const reload = useCallback(async () => {
    const page = await backend.chatPage(undefined, Math.min(200, Math.max(PAGE, msgsRef.current.length)));
    const ids = new Set(page.messages.map((m) => m.id));
    setMsgs((prev) => mergeMessages(prev, page.messages));
    setReactions((prev) => [...prev.filter((r) => !ids.has(r.message_id)), ...page.reactions]);
    setReads(page.reads);
    setLoaded(true);
    if (page.messages.length < PAGE && msgsRef.current.length <= page.messages.length) setOlder('done');
  }, []);

  const outbox = useOutbox(
    me,
    (m) => { atBottom.current = true; setMsgs((prev) => mergeMessages(prev, [m])); },
    (e) => s.toast(friendlyError(e), 'bad'),
  );

  // first page, then live changes (a burst of changes is one reload)
  useEffect(() => {
    void reload().catch((e) => { s.toast(friendlyError(e), 'bad'); setLoaded(true); });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = s.onChat((e) => {
      if (e.type === 'typing') { if (e.user !== me) setTypingAt(Date.now()); return; }
      clearTimeout(timer);
      timer = setTimeout(() => { void reload().catch(() => {}); }, 120);
    });
    return () => { off(); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "the chat is open on this phone": now, every 20 s, and on coming back to it
  useEffect(() => {
    const ping = () => { if (document.visibilityState === 'visible') void backend.chatActive().catch(() => {}); };
    ping();
    const i = setInterval(ping, 20_000);
    document.addEventListener('visibilitychange', ping);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', ping); };
  }, []);

  // Escape closes, like a sheet
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [close]);

  // a message that arrived through the list leaves the outbox
  useEffect(() => {
    const ids = new Set(msgs.map((m) => m.client_id).filter((x): x is string => !!x));
    if (ids.size) outbox.settle(ids);
  }, [msgs, outbox]);

  const shown = useMemo(() => {
    const have = new Set(msgs.map((m) => m.client_id));
    const waiting = outbox.items.filter((o) => !have.has(o.client_id)).map((o) => outToMessage(o, w?.crew.id ?? ''));
    return [...msgs, ...waiting];
  }, [msgs, outbox.items, w?.crew.id]);
  const rows = useMemo(() => layoutChat(shown, s.me?.time_zone ?? undefined), [shown, s.me?.time_zone]);
  const partnerRead = reads.find((r) => r.user_id !== me);
  const myRead = reads.find((r) => r.user_id === me);

  // read up to the newest of the partner's messages once the bottom is in view
  const markRead = useCallback(() => {
    if (document.visibilityState !== 'visible' || !atBottom.current) return;
    const newest = [...msgsRef.current].reverse().find((m) => m.sender !== me && !m.id.startsWith('out:'));
    if (!newest || newest.created_at === lastMarked.current) return;
    if (myRead && Date.parse(myRead.last_read_at) >= Date.parse(newest.created_at)) { s.setChatUnread(0); return; }
    lastMarked.current = newest.created_at;
    s.setChatUnread(0);
    void backend.markChatRead(newest.created_at).catch(() => { lastMarked.current = ''; });
  }, [me, myRead, s]);
  useEffect(() => { markRead(); }, [msgs, reads, markRead]);
  useEffect(() => {
    const v = () => markRead();
    document.addEventListener('visibilitychange', v);
    return () => document.removeEventListener('visibilitychange', v);
  }, [markRead]);

  // stay at the bottom as messages come in; keep the place when earlier ones are added above
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (keepFromBottom.current != null) { el.scrollTop = el.scrollHeight - keepFromBottom.current; keepFromBottom.current = null; }
    else if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [rows.length, loaded]);

  const loadOlder = async () => {
    const oldest = msgsRef.current[0];
    if (!oldest || older !== 'idle') return;
    setOlder('loading');
    try {
      const page = await backend.chatPage(oldest.created_at, PAGE);
      const el = listRef.current;
      if (el) keepFromBottom.current = el.scrollHeight - el.scrollTop;
      setMsgs((prev) => mergeMessages(page.messages, prev));
      setReactions((prev) => [...prev, ...page.reactions.filter((r) => !prev.some((x) => x.id === r.id))]);
      setOlder(page.messages.length < PAGE ? 'done' : 'idle');
    } catch {
      setOlder('idle');
    }
  };
  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    if (el.scrollTop < 120 && loaded && msgsRef.current.length >= PAGE) void loadOlder();
    if (atBottom.current) markRead();
  };

  if (!w || !s.me) return null;
  const nameOf = (id: string | null) => (id ? w.profiles.find((p) => p.id === id)?.name ?? t.chat.leftAccount : t.chat.leftAccount);
  const byId = new Map(shown.map((m) => [m.id, m]));
  const reactsOf = (id: string) => {
    const here = reactions.filter((r) => r.message_id === id);
    return [...new Set(here.map((r) => r.emoji))].map((emoji) => ({
      emoji, n: here.filter((r) => r.emoji === emoji).length, mine: here.some((r) => r.emoji === emoji && r.user_id === me),
    }));
  };
  const replyOf = (m: ChatMessage) => {
    const r = m.reply_to ? byId.get(m.reply_to) : null;
    if (!r) return null;
    const text = r.deleted_at ? t.chat.deleted : r.body || (r.media_kind === 'gif' ? t.chat.gif : r.media ? t.chat.photo : '…');
    return { name: nameOf(r.sender), text };
  };

  let status = '';
  if (now - typingAt < TYPING_MS) status = t.chat.typing;
  else if (partnerRead?.active_until) {
    const until = Date.parse(partnerRead.active_until);
    if (until > now) status = t.chat.here;
    else {
      const min = Math.max(1, Math.round((now - (until - 45_000)) / 60_000));
      status = min < 60 ? fill(t.chat.activeMin, { n: min }) : min < 24 * 60 ? fill(t.chat.activeH, { n: Math.round(min / 60) }) : '';
    }
  }

  const screen = (
    <div className="chat" role="dialog" aria-modal="true" aria-label={t.chat.title}>
      <header className="chat-head">
        <button className="icon-btn chat-back" aria-label={t.chat.back} onClick={close}><Icon name="back" /></button>
        <Avatar p={partner} size={38} />
        <div className="chat-who">
          <div className="chat-name">{partner?.name ?? t.common.partner}</div>
          <div className={`chat-status hud ${status === t.chat.typing ? 'typing' : ''}`} aria-live="polite">{status}</div>
        </div>
      </header>
      <div className="chat-list" ref={listRef} onScroll={onScroll}>
        {older === 'loading' && <div className="chat-older hud dim">{t.chat.loadingOlder}</div>}
        {loaded && shown.length === 0 && (
          <div className="chat-empty">
            <Icon name="chat" size={34} />
            <p>{fill(t.chat.empty, { name: partner?.name ?? t.common.partner })}</p>
            <p className="dim">{t.chat.emptyHint}</p>
          </div>
        )}
        {rows.map((r) => {
          if (r.kind === 'day') return <div key={'d' + r.day} className="chat-day hud"><span>{dayLabel(t, r.day)}</span></div>;
          const m = r.m;
          if (m.system) return <div key={m.id} className="chat-sys" data-id={m.id} data-system={m.system}>{systemText(t, m, w, me, nameOf)}</div>;
          const mine = !!m.sender && m.sender === me;
          const out = m.id.startsWith('out:') ? outbox.items.find((o) => 'out:' + o.client_id === m.id) : undefined;
          return (
            <Bubble
              key={m.id} m={m} mine={mine} first={r.first} last={r.last}
              seen={mine && !out ? seenBy(m, partnerRead) : undefined}
              pending={!!out && !out.failed} failed={!!out?.failed}
              onRetry={out ? () => outbox.retry(out.client_id) : undefined}
              reply={replyOf(m)}
              reacts={reactsOf(m.id)}
            />
          );
        })}
      </div>
      <Composer me={me} onSend={(body) => { atBottom.current = true; outbox.send({ body }); }} onTyping={s.chatTyping} />
    </div>
  );
  const root = typeof document !== 'undefined' ? document.querySelector('.app') ?? document.body : null;
  return root ? createPortal(screen, root) : screen;
}
