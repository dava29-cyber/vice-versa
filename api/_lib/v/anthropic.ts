// The Anthropic adapter. Not active: provider.ts returns it only when the owner sets V_PROVIDER=anthropic
// and ANTHROPIC_API_KEY. Uses the official SDK; the stable system prompt is cached, effort is low (chat).
import Anthropic from '@anthropic-ai/sdk';
import type { ModelRequest, Provider, StreamEvent } from './types.js';

export function anthropicProvider(apiKey: string, model: string): Provider {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 60_000 });
  return {
    id: 'anthropic',
    model,
    async *stream(req: ModelRequest, signal: AbortSignal): AsyncIterable<StreamEvent> {
      const stream = client.messages.stream({
        model,
        max_tokens: req.maxTokens,
        system: [
          { type: 'text', text: req.system, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: req.context },
        ],
        messages: req.messages,
        ...(req.tools.length ? {
          tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema as Anthropic.Tool.InputSchema })),
          tool_choice: { type: 'auto' as const },
        } : {}),
        output_config: { effort: 'low' },
      }, { signal });

      for await (const ev of stream) {
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield { t: 'text', text: ev.delta.text };
      }
      const msg = await stream.finalMessage();
      for (const b of msg.content) {
        if (b.type === 'tool_use') yield { t: 'tool', name: b.name, input: b.input };
      }
      const u = msg.usage;
      yield {
        t: 'done',
        stop: msg.stop_reason ?? 'end_turn',
        usage: { input: u.input_tokens, cacheWrite: u.cache_creation_input_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, output: u.output_tokens },
      };
    },
  };
}
