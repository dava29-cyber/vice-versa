// Push for a line of the activity feed: whether it goes out (the recipient's settings, quiet hours in their
// own time zone) and what the lock screen shows (full / safe: no amounts or private text / hidden).
// The feed itself is written by the database (supabase/migrations/2026-12-18-activity.sql) and read in the app.
import { langOf, type Lang } from './pushText.js';
import { zoneOr, localParts } from './schedule.js';

export type Preview = 'full' | 'safe' | 'hidden';
export type Level = 'important' | 'regular' | 'minor';
export interface Prefs {
  off: string[];
  quiet: boolean;
  quiet_from: number;
  quiet_to: number;
  quiet_important: boolean;
  preview: Preview;
}
export const DEFAULT_PREFS: Prefs = { off: [], quiet: true, quiet_from: 23, quiet_to: 8, quiet_important: false, preview: 'safe' };
export { langOf };

/** Quiet hours [from, to) on the recipient's own clock; 23 → 8 runs past midnight. */
export function isQuiet(p: Prefs, now: Date, tz: string | null | undefined): boolean {
  if (!p.quiet || p.quiet_from === p.quiet_to) return false;
  const h = localParts(now, zoneOr(tz)).hour;
  return p.quiet_from < p.quiet_to ? h >= p.quiet_from && h < p.quiet_to : h >= p.quiet_from || h < p.quiet_to;
}

export function shouldPush(p: Prefs, level: Level, category: string, now: Date, tz: string | null | undefined): boolean {
  if (level === 'minor') return false;
  if (p.off.includes(category)) return false;
  if (isQuiet(p, now, tz)) return level === 'important' && p.quiet_important;
  return true;
}

const INTL: Record<Lang, string> = { en: 'en-US', uk: 'uk-UA', ru: 'ru-RU' };
const money = (lang: Lang, n: number, sign = false) => {
  const s = new Intl.NumberFormat(INTL[lang], { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(Math.abs(n));
  return (n < 0 ? '−' : sign ? '+' : '') + s;
};
const when = (lang: Lang, day: unknown, time: unknown) => {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  const d = new Intl.DateTimeFormat(INTL[lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
  if (typeof time !== 'string' || !/^\d{2}:\d{2}/.test(time)) return d;
  const [h, m] = time.split(':').map(Number);
  return `${d}, ${lang === 'en' ? `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : time.slice(0, 5)}`;
};
const GAMES: Record<Lang, Record<string, string>> = {
  en: { pool: 'Pool', sea: 'Sea Battle', skyline: 'Skyline' },
  uk: { pool: 'Більярд', sea: 'Морський бій', skyline: 'Skyline' },
  ru: { pool: 'Бильярд', sea: 'Морской бой', skyline: 'Skyline' },
};

interface Line { kind: string; data: Record<string, unknown>; actorName: string; count: number }
type Say = (x: { t: string; w: string; full: boolean; d: Record<string, unknown>; m: (n: number, sign?: boolean) => string; g: string }) => string;

// Russian and Ukrainian avoid past-tense verbs that change with the person's gender: "{name}: what happened".
const TEXT: Record<Lang, { hidden: string; say: Record<string, Say> }> = {
  en: {
    hidden: 'Something new',
    say: {
      'plan.added': ({ t, w }) => `New plan: “${t}”${w ? `, ${w}` : ''}`,
      'plan.moved': ({ t, w }) => `Moved “${t}”${w ? ` to ${w}` : ''}`,
      'plan.edited': ({ t }) => `Changed the plan “${t}”`,
      'plan.cancelled': ({ t, w }) => `Cancelled “${t}”${w ? ` (${w})` : ''}`,
      'date.invited': ({ t, w }) => `Asks you on a date: “${t}”${w ? `, ${w}` : ''}`,
      'date.yes': ({ t }) => `Yes to “${t}”! 🎉`,
      'date.no': ({ t, full, d }) => `Can’t make “${t}”${full && d.note ? ` — ${d.note}` : ''}`,
      'savings.updated': ({ full, d, m }) => full ? `Savings updated: ${m(Number(d.balance))}${d.delta != null ? ` (${m(Number(d.delta), true)})` : ''}` : 'Savings updated',
      'goal.added': ({ t, full, d, m }) => `New savings goal “${t}”${full ? `: ${m(Number(d.target))}` : ''}`,
      'goal.done': ({ t }) => `Savings goal reached: “${t}”`,
      'goal.moved': ({ t, full, d, m }) => full ? `${m(Number(d.amount), true)} on “${t}”` : `Money moved on “${t}”`,
      'bill.added': ({ t, full, d, m }) => `New bill “${t}”${full ? `: ${m(Number(d.amount))}` : ''}`,
      'future.added': ({ t }) => `New dream: “${t}”`,
      'future.done': ({ t }) => `Dream come true: “${t}”`,
      'future.edited': ({ t }) => `Changed “${t}”`,
      'decision.added': ({ t }) => `Let’s decide together: “${t}”`,
      'decision.answered': ({ t }) => `Answered “${t}” — your turn`,
      'decision.revealed': ({ t }) => `Both answers are in: “${t}”`,
      'decision.made': ({ t }) => `Decided: “${t}”`,
      'task.assigned': ({ t }) => `A to-do for you: “${t}”`,
      'task.done': ({ t }) => `Done: “${t}”`,
      'memory.added': ({ t }) => `New memory: “${t}”`,
      'memory.edited': ({ t }) => `Changed the memory “${t}”`,
      'safehouse.added': () => 'Something new in the Safehouse',
      'mission.new': ({ t }) => `New mission for you: “${t}”`,
      'game.invited': ({ g }) => `Challenges you: ${g}`,
    },
  },
  uk: {
    hidden: 'Щось нове',
    say: {
      'plan.added': ({ t, w }) => `Новий план: «${t}»${w ? `, ${w}` : ''}`,
      'plan.moved': ({ t, w }) => `План «${t}» перенесено${w ? ` на ${w}` : ''}`,
      'plan.edited': ({ t }) => `Зміни в плані «${t}»`,
      'plan.cancelled': ({ t, w }) => `План «${t}»${w ? ` (${w})` : ''} скасовано`,
      'date.invited': ({ t, w }) => `Запрошення на побачення: «${t}»${w ? `, ${w}` : ''}`,
      'date.yes': ({ t }) => `Так! «${t}» у силі 🎉`,
      'date.no': ({ t, full, d }) => `Не вийде: «${t}»${full && d.note ? ` — ${d.note}` : ''}`,
      'savings.updated': ({ full, d, m }) => full ? `Заощадження оновлено: ${m(Number(d.balance))}${d.delta != null ? ` (${m(Number(d.delta), true)})` : ''}` : 'Заощадження оновлено',
      'goal.added': ({ t, full, d, m }) => `Нова ціль заощаджень «${t}»${full ? `: ${m(Number(d.target))}` : ''}`,
      'goal.done': ({ t }) => `Ціль досягнуто: «${t}»`,
      'goal.moved': ({ t, full, d, m }) => full ? `${m(Number(d.amount), true)} на «${t}»` : `Рух грошей за ціллю «${t}»`,
      'bill.added': ({ t, full, d, m }) => `Новий рахунок «${t}»${full ? `: ${m(Number(d.amount))}` : ''}`,
      'future.added': ({ t }) => `Нова мрія: «${t}»`,
      'future.done': ({ t }) => `Мрія здійснилася: «${t}»`,
      'future.edited': ({ t }) => `Зміни в «${t}»`,
      'decision.added': ({ t }) => `Треба вирішити разом: «${t}»`,
      'decision.answered': ({ t }) => `Відповідь щодо «${t}» є — твоя черга`,
      'decision.revealed': ({ t }) => `Обидві відповіді є: «${t}»`,
      'decision.made': ({ t }) => `Рішення ухвалено: «${t}»`,
      'task.assigned': ({ t }) => `Справа для тебе: «${t}»`,
      'task.done': ({ t }) => `Готово: «${t}»`,
      'memory.added': ({ t }) => `Новий спогад: «${t}»`,
      'memory.edited': ({ t }) => `Зміни в спогаді «${t}»`,
      'safehouse.added': () => 'У сховку щось нове',
      'mission.new': ({ t }) => `Нова місія для тебе: «${t}»`,
      'game.invited': ({ g }) => `Виклик у гру: ${g}`,
    },
  },
  ru: {
    hidden: 'Что-то новое',
    say: {
      'plan.added': ({ t, w }) => `Новый план: «${t}»${w ? `, ${w}` : ''}`,
      'plan.moved': ({ t, w }) => `План «${t}» перенесён${w ? ` на ${w}` : ''}`,
      'plan.edited': ({ t }) => `Изменения в плане «${t}»`,
      'plan.cancelled': ({ t, w }) => `План «${t}»${w ? ` (${w})` : ''} отменён`,
      'date.invited': ({ t, w }) => `Приглашение на свидание: «${t}»${w ? `, ${w}` : ''}`,
      'date.yes': ({ t }) => `Да! «${t}» в силе 🎉`,
      'date.no': ({ t, full, d }) => `Не получится: «${t}»${full && d.note ? ` — ${d.note}` : ''}`,
      'savings.updated': ({ full, d, m }) => full ? `Накопления обновлены: ${m(Number(d.balance))}${d.delta != null ? ` (${m(Number(d.delta), true)})` : ''}` : 'Накопления обновлены',
      'goal.added': ({ t, full, d, m }) => `Новая цель накоплений «${t}»${full ? `: ${m(Number(d.target))}` : ''}`,
      'goal.done': ({ t }) => `Цель достигнута: «${t}»`,
      'goal.moved': ({ t, full, d, m }) => full ? `${m(Number(d.amount), true)} на «${t}»` : `Движение денег по цели «${t}»`,
      'bill.added': ({ t, full, d, m }) => `Новый счёт «${t}»${full ? `: ${m(Number(d.amount))}` : ''}`,
      'future.added': ({ t }) => `Новая мечта: «${t}»`,
      'future.done': ({ t }) => `Мечта сбылась: «${t}»`,
      'future.edited': ({ t }) => `Изменения в «${t}»`,
      'decision.added': ({ t }) => `Нужно решить вместе: «${t}»`,
      'decision.answered': ({ t }) => `Ответ по «${t}» есть — твоя очередь`,
      'decision.revealed': ({ t }) => `Оба ответа есть: «${t}»`,
      'decision.made': ({ t }) => `Решение принято: «${t}»`,
      'task.assigned': ({ t }) => `Дело для тебя: «${t}»`,
      'task.done': ({ t }) => `Готово: «${t}»`,
      'memory.added': ({ t }) => `Новое воспоминание: «${t}»`,
      'memory.edited': ({ t }) => `Изменения в воспоминании «${t}»`,
      'safehouse.added': () => 'В убежище что-то новое',
      'mission.new': ({ t }) => `Новая миссия для тебя: «${t}»`,
      'game.invited': ({ g }) => `Вызов в игру: ${g}`,
    },
  },
};

/** The chat is open on the recipient's phone right now (it says so every 20 s for 45 s): no push. */
export function chatMuted(activeUntil: string | null | undefined, now: Date): boolean {
  return !!activeUntil && Date.parse(activeUntil) > now.getTime();
}

const CHAT: Record<Lang, { photo: string; card: Record<string, string>; count: (n: number) => string }> = {
  en: {
    photo: '📷 Photo',
    card: { plan: '📅 Plan', mission: '🎯 Mission', place: '📍 Place', memory: '📸 Memory', game: '🎮 Game', gift: '🎁 Gift', goal: '💰 Savings goal', decision: '🤔 Decision', future: '✨ Dream' },
    count: (n) => (n === 1 ? 'New message' : `${n} new messages`),
  },
  uk: {
    photo: '📷 Фото',
    card: { plan: '📅 План', mission: '🎯 Місія', place: '📍 Місце', memory: '📸 Спогад', game: '🎮 Гра', gift: '🎁 Подарунок', goal: '💰 Ціль', decision: '🤔 Рішення', future: '✨ Мрія' },
    count: (n) => {
      if (n === 1) return 'Нове повідомлення';
      const f = new Intl.PluralRules('uk').select(n);
      return `${n} ${f === 'one' ? 'нове повідомлення' : f === 'few' ? 'нові повідомлення' : 'нових повідомлень'}`;
    },
  },
  ru: {
    photo: '📷 Фото',
    card: { plan: '📅 План', mission: '🎯 Миссия', place: '📍 Место', memory: '📸 Воспоминание', game: '🎮 Игра', gift: '🎁 Подарок', goal: '💰 Цель', decision: '🤔 Решение', future: '✨ Мечта' },
    count: (n) => {
      if (n === 1) return 'Новое сообщение';
      const f = new Intl.PluralRules('ru').select(n);
      return `${n} ${f === 'one' ? 'новое сообщение' : f === 'few' ? 'новых сообщения' : 'новых сообщений'}`;
    },
  },
};

/** A chat push: in "full" the last message itself (or what it carries), otherwise only how many there are. */
function chatPushBody(lang: Lang, preview: Preview, d: Record<string, unknown>, count: number): string {
  const C = CHAT[lang];
  const n = Math.max(1, count);
  if (preview !== 'full') return C.count(n);
  const text = String(d.text ?? '').trim();
  const what = text ? text.slice(0, 100)
    : d.media_kind === 'gif' ? 'GIF'
    : d.media_kind === 'photo' ? C.photo
    : typeof d.card_type === 'string' && C.card[d.card_type] ? C.card[d.card_type]
    : C.count(1);
  return n > 1 ? `${C.count(n)}: ${what}` : what;
}

/** The push for one feed line: the partner's name as the title, what happened as the text. */
export function activityPushText(lang: Lang, preview: Preview, a: Line): { title: string; body: string } {
  const L = TEXT[lang];
  if (preview === 'hidden') return { title: 'VICE VERSA', body: L.hidden };
  const d = a.data ?? {};
  if (a.kind === 'chat.message') return { title: a.actorName || 'VICE VERSA', body: chatPushBody(lang, preview, d, a.count) };
  const say = L.say[a.kind];
  const body = say
    ? say({
        t: String(d.title ?? '').slice(0, 80), w: when(lang, d.day, d.at_time), full: preview === 'full', d,
        m: (n, sign) => money(lang, n, sign), g: GAMES[lang][String(d.game)] ?? String(d.game ?? ''),
      })
    : L.hidden;
  return { title: a.actorName || 'VICE VERSA', body: a.count > 1 ? `${body} (×${a.count})` : body };
}

/** Where tapping the push opens the app. */
export function activityUrl(refTable: string, refId: string | null): string {
  const id = refId ? encodeURIComponent(refId) : '';
  switch (refTable) {
    case 'events': return `/?tab=jobs&plan=${id}`;
    case 'savings_snapshots': case 'savings_goals': case 'recurring': return '/?tab=bank';
    case 'missions': return `/?mission=${id}`;
    case 'game_matches': return `/?game=${id}`;
    case 'chat_messages': return '/?chat';
    default: return '/?activity=1';
  }
}
