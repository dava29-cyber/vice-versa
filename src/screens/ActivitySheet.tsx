// Notifications: everything the partner did in your shared life, newest first. Written by the server
// (the demo writes it the same way), read here. Opening the sheet marks what you saw as read.
import { useEffect, useMemo, useState } from 'react';
import { Sheet } from '../components/Sheet';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { backend } from '../backend';
import { fill, useT, type Dict } from '../i18n';
import { fmtClock, fmtMoney, fmtShortDay, fmtDate } from '../i18n/format';
import { NotifySettings } from './NotifySettings';
import type { Activity, ActivityCategory, World } from '../game/types';
import { sfx } from '../lib/sound';

const CAT_ICON: Record<ActivityCategory, string> = { plans: 'calendar', money: 'bank', life: 'star', memories: 'cam', play: 'dice', chat: 'chat' };

function when(day: unknown, time: unknown): string {
  if (typeof day !== 'string') return '';
  const d = fmtDate(day + 'T12:00:00', { weekday: 'short', month: 'short', day: 'numeric' });
  return typeof time === 'string' && time ? `${d}, ${fmtClock(time)}` : d;
}

export function activityText(t: Dict, a: Activity, name: string): string {
  const d = a.data as Record<string, unknown>;
  const n = (k: string) => Number(d[k] ?? 0);
  const amount = a.kind === 'goal.moved' ? fmtMoney(n('amount'), { sign: true }) : fmtMoney(n(a.kind === 'goal.added' ? 'target' : 'amount'));
  const games = (t.arcade.games ?? {}) as Record<string, string>;
  let text = fill(t.activity.say[a.kind] ?? a.kind, {
    name, title: String(d.title ?? ''), when: when(d.day, d.at_time), amount, balance: fmtMoney(n('balance')), game: games[String(d.game)] ?? String(d.game ?? ''),
  });
  if (a.kind === 'savings.updated' && d.delta != null) text += ' ' + fill(t.activity.delta, { delta: fmtMoney(n('delta'), { sign: true }) });
  if (a.kind === 'date.no' && d.note) text += ` — ${String(d.note)}`;
  return text;
}

function ago(t: Dict, iso: string, now: number): string {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return t.activity.ago.now;
  if (m < 60) return fill(t.activity.ago.min, { n: m });
  if (m < 24 * 60) return fill(t.activity.ago.h, { n: Math.round(m / 60) });
  if (m < 7 * 24 * 60) return fill(t.activity.ago.d, { n: Math.round(m / 1440) });
  return fmtShortDay(iso);
}

/** Where a line leads, or null when what it is about has been deleted since. */
export function activityTarget(a: Activity, w: World): string | null {
  const id = a.ref_id;
  const has = <T extends { id: string }>(xs: T[] | undefined) => !id || (xs ?? []).some((x) => x.id === id);
  switch (a.ref_table) {
    case 'events': return has(w.events) ? '/?tab=jobs&calendar' : null;
    case 'savings_snapshots': case 'recurring': return '/?tab=bank';
    case 'savings_goals': return has(w.goals) ? '/?tab=bank' : null;
    case 'future_goals': return has(w.futures) ? '/?tab=progress&future' : null;
    case 'decisions': return has(w.decisions) ? '/?tab=phone&decide' : null;
    case 'tasks': return has(w.tasks) ? '/?tab=jobs&plan' : null;
    case 'memories': return has(w.memories) ? '/?memories' : null;
    case 'room_items': return '/?safehouse';
    case 'missions': return has(w.missions) ? `/?mission=${id}` : null;
    case 'game_matches': return has(w.games) ? `/?game=${id}` : null;
    default: return null;
  }
}

export function ActivitySheet() {
  const t = useT();
  const s = useStore();
  const w = s.world;
  const [settings, setSettings] = useState(false);
  // chat lines send the push; the chat has its own badge, so they never show here
  const lines = useMemo(() => (w?.activity ?? []).filter((a) => a.category !== 'chat'), [w?.activity]);
  // what was new when the sheet opened stays under "New" while it is open
  const [fresh] = useState(() => new Set(lines.filter((a) => !a.read_at).map((a) => a.id)));
  const now = Date.now();

  useEffect(() => {
    if (!fresh.size) return;
    const timer = window.setTimeout(() => { void backend.markActivityRead([...fresh]).then(() => s.refresh()).catch(() => {}); }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!w) return null;
  const today = new Date().toDateString();
  const groups: [string, Activity[]][] = [
    [t.activity.new, lines.filter((a) => fresh.has(a.id))],
    [t.activity.today, lines.filter((a) => !fresh.has(a.id) && new Date(a.updated_at).toDateString() === today)],
    [t.activity.earlier, lines.filter((a) => !fresh.has(a.id) && new Date(a.updated_at).toDateString() !== today)],
  ];
  const nameOf = (id: string) => w.profiles.find((p) => p.id === id)?.name ?? t.common.partner;
  const open = (a: Activity) => {
    const to = activityTarget(a, w);
    if (!to) { s.toast(t.activity.gone, 'info'); return; }
    sfx.tap();
    s.go(to);
  };
  const markAll = async () => { await s.run(async () => { await backend.markActivityRead('all'); return true; }); };

  return (
    <Sheet tall onClose={() => s.openActivity(false)}>
      <div className="sheet-body activity">
        <div className="row act-head">
          <div className="display grow" style={{ fontSize: 28 }}>{t.activity.title}</div>
          <button className="icon-btn act-settings" aria-label={t.activity.settings} onClick={() => setSettings(true)}><Icon name="settings" /></button>
        </div>
        {lines.some((a) => !a.read_at) && <button className="btn ghost sm act-mark" onClick={markAll}>{t.activity.markAll}</button>}
        {lines.length === 0 && <p className="dim act-empty">{fill(t.activity.empty, { name: s.partner?.name ?? t.common.partner })}</p>}
        {groups.map(([label, list]) => list.length > 0 && (
          <section key={label} className="act-group">
            <div className="section-title">{label}</div>
            {list.map((a) => {
              const actor = w.profiles.find((p) => p.id === a.actor) ?? null;
              return (
                <div key={a.id} className={`act-row ${fresh.has(a.id) ? 'unread' : ''}`} data-kind={a.kind} data-unread={String(!a.read_at && fresh.has(a.id))} data-level={a.level}>
                  <button className="act-main" onClick={() => open(a)}>
                    <Avatar p={actor} size={36} />
                    <div className="grow">
                      <div className="act-text">{activityText(t, a, nameOf(a.actor))}</div>
                      <div className="act-meta hud dim">
                        <Icon name={CAT_ICON[a.category]} size={12} /> {ago(t, a.updated_at, now)}
                        {a.count > 1 && <span className="act-count"> · {fill(t.activity.times, { n: a.count })}</span>}
                      </div>
                    </div>
                  </button>
                  {a.kind === 'date.invited' && <InviteAnswer eventId={a.ref_id} />}
                </div>
              );
            })}
          </section>
        ))}
      </div>
      {settings && <NotifySettings onClose={() => setSettings(false)} />}
    </Sheet>
  );
}

/** Yes or no to a date, right where it was asked: the feed, the calendar, later the chat. */
export function InviteAnswer({ eventId }: { eventId: string | null }) {
  const t = useT();
  const s = useStore();
  const [why, setWhy] = useState<string | null>(null);
  const ev = s.world?.events.find((e) => e.id === eventId);
  if (!ev || !s.me || ev.invitee !== s.me.id) return null;
  if (ev.invite === 'yes') return <div className="invite-done hud good">{t.activity.answeredYes}</div>;
  if (ev.invite === 'no') return <div className="invite-done hud dim">{t.activity.answeredNo}</div>;
  if (ev.invite !== 'pending') return null;
  const answer = async (yes: boolean, note = '') => {
    const ok = await s.run(async () => { await backend.answerInvite(ev.id, yes, note); return true; });
    if (ok) { s.showMood({ kind: yes ? 'happy' : 'sad', title: ev.title }); setWhy(null); }
  };
  return (
    <div className="invite-answer">
      {why == null ? (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn sm primary invite-yes" onClick={() => answer(true)}>{t.activity.yes}</button>
          <button className="btn sm ghost invite-no" onClick={() => setWhy('')}>{t.activity.no}</button>
        </div>
      ) : (
        <div className="row" style={{ gap: 8 }}>
          <input className="input grow invite-why" maxLength={140} placeholder={t.activity.noNote} value={why} onChange={(e) => setWhy(e.target.value)} data-autofocus />
          <button className="btn sm bad invite-send" onClick={() => answer(false, why.trim())}>{t.activity.noSend}</button>
        </div>
      )}
    </div>
  );
}
