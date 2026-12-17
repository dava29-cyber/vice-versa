// Shapes shared by V's server modules. Nothing here talks to a database or a model.

export type Lang = 'en' | 'uk' | 'ru';
export type Form = 'female' | 'male' | 'neutral';

export interface VThread {
  id: string;
  kind: 'personal' | 'shared';
  owner: string | null;   // personal only
  crew_id: string | null; // shared only
  closed_at?: string | null;
}

export interface VMessage {
  id: string;
  thread_id: string;
  role: 'user' | 'v';
  author: string | null;
  body: string;
  to_v: boolean;
  status: 'done' | 'stopped' | 'error';
  card?: unknown;
  created_at: string;
}

/** What the person chose for V. Only the name and the grammatical form reach the model; the look never does. */
export interface Persona { name: string; form: Form }

export interface Turn { role: 'user' | 'assistant'; content: string }

export interface ToolDef { name: string; description: string; input_schema: Record<string, unknown> }

/** Everything one model call gets. `system` is the same for every call (cached); `context` is small and changes. */
export interface ModelRequest {
  system: string;
  context: string;
  messages: Turn[];
  tools: ToolDef[];
  maxTokens: number;
  /** Set only when the owner turned web search on: the provider's own search, at most maxUses per answer. */
  webSearch?: { maxUses: number; timeZone: string };
}

export interface Usage { input: number; cacheWrite: number; cacheRead: number; output: number; searches?: number }

export interface Source { title: string; url: string }

export type StreamEvent =
  | { t: 'text'; text: string }
  | { t: 'tool'; name: string; input: unknown }
  | { t: 'sources'; items: Source[] }
  | { t: 'done'; stop: string; usage: Usage };

export interface Provider {
  id: 'anthropic' | 'mock';
  model: string;
  stream(req: ModelRequest, signal: AbortSignal): AsyncIterable<StreamEvent>;
}
