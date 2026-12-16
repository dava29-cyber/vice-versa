import { describe, expect, it } from 'vitest';
import { amountInput, categoryLabel, dayTotals, formatMoney, formatMoneyCompact, loggedMonths, monthLabel, monthSummary, prevMonth, totalsOf } from './money';
import { setLang } from '../i18n';
import { A, B, mkMission, mkMoney, mkWorld } from './fixtures';

describe('money', () => {
  const money = [
    mkMoney({ user_id: A, day: '2026-11-03', kind: 'made', amount: 2000, category: 'salary' }),
    mkMoney({ user_id: A, day: '2026-11-03', kind: 'spent', amount: 45.5, category: 'food' }),
    mkMoney({ user_id: B, day: '2026-11-03', kind: 'spent', amount: 0.1 }),
    mkMoney({ user_id: B, day: '2026-11-03', kind: 'spent', amount: 0.2 }),
    mkMoney({ user_id: B, day: '2026-11-20', kind: 'made', amount: 1500, category: 'salary' }),
    mkMoney({ user_id: B, day: '2026-11-21', kind: 'spent', amount: 1800, category: 'rent' }),
    mkMoney({ user_id: A, day: '2026-10-10', kind: 'made', amount: 1000 }),
    mkMoney({ user_id: A, day: '2026-10-11', kind: 'spent', amount: 400 }),
  ];
  const world = mkWorld({
    money,
    missions: [mkMission({ status: 'completed', completed_at: '2026-11-15T12:00:00', cash_reward: 250 })],
  });

  it('totals round to cents', () => {
    expect(totalsOf(money.slice(2, 4))).toEqual({ made: 0, spent: 0.3, saved: -0.3 });
  });
  it('day totals split by player', () => {
    const d = dayTotals(money, '2026-11-03', [A, B]);
    expect(d.made).toBe(2000);
    expect(d.spent).toBe(45.8);
    expect(d.byUser[A]).toEqual({ made: 2000, spent: 45.5, saved: 1954.5 });
    expect(d.byUser[B].spent).toBe(0.3);
  });
  it('month summary: saved, rate, top spend, best day, previous month, goal', () => {
    const s = monthSummary(world, '2026-11');
    expect(s.made).toBe(3500);
    expect(s.spent).toBe(1845.8);
    expect(s.saved).toBe(1654.2);
    expect(s.savingsRate).toBeCloseTo(1654.2 / 3500);
    expect(s.topSpend).toEqual({ category: 'rent', amount: 1800 });
    expect(s.bestDay).toEqual({ day: '2026-11-03', saved: 1954.2 });
    expect(s.daily).toHaveLength(30);
    expect(s.daysLogged).toBe(3);
    expect(s.previous.saved).toBe(600);
    expect(s.goalMet).toBe(true);
    expect(s.byUser[B].saved).toBe(-300.3);
    expect(s.missionsPassed).toBe(1);
    expect(s.gameCashEarned).toBe(250);
  });
  it('empty month', () => {
    const s = monthSummary(world, '2026-12');
    expect(s).toMatchObject({ made: 0, spent: 0, saved: 0, savingsRate: 0, topSpend: null, bestDay: null, daysLogged: 0 });
    expect(s.daily).toHaveLength(31);
  });
  it('helpers', () => {
    expect(prevMonth('2026-01')).toBe('2025-12');
    expect(loggedMonths(world)).toEqual(['2026-11', '2026-10']);
    expect(formatMoney(1654.2)).toBe('$1,654.20');
    expect(formatMoney(-300)).toBe('−$300');
    expect(formatMoney(25, { sign: true })).toBe('+$25');
  });
});

describe('formatMoneyCompact', () => {
  it('keeps everyday amounts exact and shortens only the huge ones', () => {
    expect(formatMoneyCompact(2426.18)).toBe('$2,426.18');
    expect(formatMoneyCompact(99999.99)).toBe('$99,999.99');
    expect(formatMoneyCompact(249339.7)).toBe('$249.3K');
    expect(formatMoneyCompact(1237047.89)).toBe('$1.24M');
    expect(formatMoneyCompact(-987654.32)).toBe('−$987.7K');
  });
});

describe('amountInput', () => {
  it('reads a comma the way the reader\'s keyboard means it', async () => {
    expect(amountInput('12.50')).toBe('12.50');
    expect(amountInput('1,250')).toBe('1250'); // English: thousands
    await setLang('ru');
    expect(amountInput('12,50')).toBe('12.50'); // Russian: decimal comma, not 1250
    expect(amountInput('$1 250,5')).toBe('1250.5');
    expect(amountInput('12.50')).toBe('12.50');
    await setLang('en');
  });
  it('keeps only one decimal point', () => {
    expect(amountInput('1.2.3')).toBe('1.23');
  });
});

describe('money words in the reader\'s language', () => {
  it('names categories and months', async () => {
    expect(categoryLabel('spent', 'rent')).toBe('Rent & bills');
    expect(monthLabel('2026-12')).toBe('December 2026');
    await setLang('ru');
    expect(categoryLabel('spent', 'rent')).toBe('Аренда и счета');
    expect(monthLabel('2026-12')).toBe('Декабрь 2026');
    expect(formatMoney(1250.5)).toBe('1\u00a0250,50\u00a0$');
    await setLang('en');
  });
});
