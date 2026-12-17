// Money and limits. The database holds the counters (v_reserve / v_settle); this file only does the arithmetic.
// Amounts are micro-dollars (1 = $0.000001), so sums stay exact.
import type { ModelRequest, Usage } from './types.js';

/** Dollars per million tokens. Checked against the provider's public price page on 2026-12-17. */
export const PRICES: Record<string, { input: number; cacheWrite: number; cacheRead: number; output: number }> = {
  'claude-haiku-5-5': { input: 0.10, cacheWrite: 0.125, cacheRead: 0.01, output: 0.50 },
  'claude-sonnet-5-5': { input: 2, cacheWrite: 2.5, cacheRead: 0.10, output: 10 },
  mock: { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 },
};

/** The provider's web search: $10 per 1,000 searches. The results come back as input tokens, counted on top. */
export const SEARCH_MICRO = 10_000;
/** The most input one search can add, for the reservation (results, plus the turn sent again around them). */
const SEARCH_INPUT_TOKENS = 40_000;
export const SEARCHES_PER_ANSWER = 3;

export interface Limits { capMicro: number; perDay: number; perMinute: number; maxChars: number; maxTokens: number; webSearch: boolean }

export function limitsFrom(env: Record<string, string | undefined>): Limits {
  const num = (v: string | undefined, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) && v !== undefined && v !== '' ? Math.min(hi, Math.max(lo, n)) : d;
  };
  return {
    // the cap can be lowered by setting it, never raised above $20 without changing this line
    capMicro: Math.round(num(env.V_MONTHLY_CAP_USD, 5, 0, 20) * 1e6),
    perDay: Math.round(num(env.V_PER_DAY, 60, 1, 500)),
    perMinute: Math.round(num(env.V_PER_MINUTE, 6, 1, 30)),
    maxChars: 2000,
    maxTokens: Math.round(num(env.V_MAX_OUTPUT_TOKENS, 1200, 200, 4000)),
    // paid per search, so off until the owner sets V_WEB_SEARCH=1
    webSearch: env.V_WEB_SEARCH === '1',
  };
}

function price(model: string) {
  const p = PRICES[model];
  if (!p) throw new Error('no price for model'); // an unknown model must not run without a price
  return p;
}

/** What a finished call cost. */
export function costMicro(model: string, u: Usage): number {
  const p = price(model);
  return Math.ceil(u.input * p.input + u.cacheWrite * p.cacheWrite + u.cacheRead * p.cacheRead + u.output * p.output) + (u.searches ?? 0) * SEARCH_MICRO;
}

/** The most a call can cost: every input token uncached at the write price (dearer than plain input), plus all output. */
export function worstCaseMicro(model: string, req: ModelRequest): number {
  const p = price(model);
  const chars = req.system.length + req.context.length + req.messages.reduce((n, m) => n + m.content.length, 0)
    + JSON.stringify(req.tools).length;
  const inputTokens = Math.ceil(chars / 2) + 50; // 2 chars a token is pessimistic for every language we use
  const searches = req.webSearch ? req.webSearch.maxUses * (SEARCH_MICRO + SEARCH_INPUT_TOKENS * Math.max(p.input, p.cacheWrite)) : 0;
  return Math.ceil(inputTokens * Math.max(p.input, p.cacheWrite) + req.maxTokens * p.output + searches);
}

/** Within 80% of the month's cap: the app says so once, quietly. */
export const nearCap = (spentMicro: number, capMicro: number) => capMicro > 0 && spentMicro >= capMicro * 0.8;
