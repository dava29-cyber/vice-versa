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
