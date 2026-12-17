// Which model V talks to. Nothing is on until the owner sets V_PROVIDER and a key: a stray key alone does not
// turn V on. The mock is for automated tests only and never runs outside them.
import { anthropicProvider } from './anthropic.js';
import { mockProvider } from './mock.js';
import type { Provider } from './types.js';

export const DEFAULT_MODEL = 'claude-haiku-5-5';

export function getProvider(env: Record<string, string | undefined>): Provider | null {
  const which = env.V_PROVIDER;
  if (which === 'anthropic' && env.ANTHROPIC_API_KEY) return anthropicProvider(env.ANTHROPIC_API_KEY, env.V_MODEL || DEFAULT_MODEL);
  if (which === 'mock' && env.NODE_ENV === 'test' && !env.VERCEL) return mockProvider();
  return null;
}

/** Whether V can answer here: a provider with its key and the database settings. The phone shows V only then.
 *  Says nothing about which provider or model. */
export function vStatus(env: Record<string, string | undefined>): { on: boolean } {
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
  const anon = env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY;
  return { on: !!(getProvider(env) && url && anon && env.SUPABASE_SERVICE_ROLE_KEY) };
}
