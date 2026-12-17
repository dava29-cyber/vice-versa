// A stand-in model for automated tests. It is not an AI: every line it writes starts with "[MOCK]".
// provider.ts only hands it out when NODE_ENV is "test" and the code isn't running on Vercel.
import type { ModelRequest, Provider, StreamEvent } from './types.js';

export function mockProvider(): Provider {
  return {
    id: 'mock',
    model: 'mock',
    async *stream(req: ModelRequest, signal: AbortSignal): AsyncIterable<StreamEvent> {
      const last = req.messages[req.messages.length - 1]?.content ?? '';
      const words = `[MOCK] Test reply to ${req.messages.length} turn(s), last ${last.length} chars.`.split(' ');
      for (const w of words) {
        if (signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        await new Promise((r) => setTimeout(r, 1));
        yield { t: 'text', text: `${w} ` };
      }
      if (/remind me/i.test(last)) yield { t: 'tool', name: 'propose_reminder', input: { text: 'Mock reminder', date: '2099-01-01', hour: 9 } };
      yield { t: 'done', stop: 'end_turn', usage: { input: 10, cacheWrite: 0, cacheRead: 0, output: words.length } };
    },
  };
}
