import { createDemoBackend } from './demo';
import { createSupabaseBackend } from './supabase';
import type { Backend } from './types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const forceDemo = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');

export const backend: Backend =
  url && key && !forceDemo ? createSupabaseBackend(url, key) : createDemoBackend();

export type { Backend, Session, NewMission } from './types';
