// The few texts the server writes itself (the evening and monthly reminders), in each player's language.
// Everything a partner triggers is written in the app (src/i18n). A new app language adds a block here too;
// until it does, its players get English.
export type Lang = 'en' | 'uk' | 'ru';
type Forms = { one: string; few?: string; many?: string; other: string };

interface CronText {
  daily: { title: string; body: string };
  tomorrow: string;
  monthly: (now?: Date) => { title: string; body: string };
  anniversary: (years: number) => string;
  clock: (hhmm: string) => string;
  bills: { title: string; line: (name: string, amount: number, today: boolean) => string };
  todos: string;
}

const INTL: Record<Lang, string> = { en: 'en-US', uk: 'uk-UA', ru: 'ru-RU' };
const pad = (n: number) => String(n).padStart(2, '0');
/** As the app writes money (src/i18n/format.ts): $1,250 / 1 250,50 $. */
const usd = (lang: Lang, n: number) =>
  new Intl.NumberFormat(INTL[lang], { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n);

export const langOf = (locale: string | null | undefined): Lang => (locale === 'uk' || locale === 'ru' ? locale : 'en');

function plural(lang: Lang, n: number, f: Forms): string {
  const cat = new Intl.PluralRules(INTL[lang]).select(n) as keyof Forms;
  return (f[cat] ?? f.other).replace('{n}', String(n));
}

/** Last month in New York, by name, standing alone ("November", "ноябрь"). */
function lastMonth(lang: Lang, now: Date): string {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit' }).format(now).split('-').map(Number);
  const name = new Intl.DateTimeFormat(INTL[lang], { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 2, 15)));
  return name.charAt(0).toLocaleUpperCase(INTL[lang]) + name.slice(1);
}

const clock24 = (t: string) => t.slice(0, 5);
const clock12 = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };

const TEXT: Record<Lang, CronText> = {
  en: {
    daily: { title: 'End of the day 💸', body: 'How much did you make and spend today? Log it in the Bank.' },
    tomorrow: 'Tomorrow 📅',
    monthly: (now = new Date()) => {
      const month = lastMonth('en', now);
      return { title: `${month} complete`, body: `See how much you two saved in ${month}. Your monthly recap is ready.` };
    },
    anniversary: (n) => `Your anniversary: ${plural('en', n, { one: '{n} year', other: '{n} years' })}`,
    clock: clock12,
    todos: 'To-dos for today ✅',
    bills: { title: 'Bills coming up 🧾', line: (name, n, today) => `${name} · ≈ ${usd('en', n)} · ${today ? 'today' : 'tomorrow'}` },
  },
  uk: {
    daily: { title: 'Кінець дня 💸', body: 'Доходи й витрати за сьогодні: запиши їх у Банку.' },
    tomorrow: 'Завтра 📅',
    monthly: (now = new Date()) => ({ title: `${lastMonth('uk', now)} позаду`, body: 'Підсумки місяця готові: дивіться, скільки ви вдвох відклали.' }),
    anniversary: (n) => `Ваша річниця: ${plural('uk', n, { one: '{n} рік', few: '{n} роки', many: '{n} років', other: '{n} року' })}`,
    clock: clock24,
    todos: 'Справи на сьогодні ✅',
    bills: { title: 'Час платити 🧾', line: (name, n, today) => `${name} · ≈ ${usd('uk', n)} · ${today ? 'сьогодні' : 'завтра'}` },
  },
  ru: {
    daily: { title: 'Конец дня 💸', body: 'Доходы и траты за сегодня: запиши их в Банке.' },
    tomorrow: 'Завтра 📅',
    monthly: (now = new Date()) => ({ title: `${lastMonth('ru', now)} позади`, body: 'Итоги месяца готовы: смотрите, сколько вы вдвоём отложили.' }),
    anniversary: (n) => `Ваша годовщина: ${plural('ru', n, { one: '{n} год', few: '{n} года', many: '{n} лет', other: '{n} года' })}`,
    clock: clock24,
    todos: 'Дела на сегодня ✅',
    bills: { title: 'Пора платить 🧾', line: (name, n, today) => `${name} · ≈ ${usd('ru', n)} · ${today ? 'сегодня' : 'завтра'}` },
  },
};

export const cronText = (lang: Lang): CronText => TEXT[lang];
