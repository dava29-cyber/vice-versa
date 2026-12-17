// The Anthropic adapter. provider.ts returns it only when the owner sets V_PROVIDER=anthropic and
// ANTHROPIC_API_KEY. Uses the official SDK; the stable system prompt is cached, effort is low (chat).
// Web search is the provider's own server tool, added only when the request carries `webSearch`.
import Anthropic from '@anthropic-ai/sdk';
import type { ModelRequest, Provider, Source, StreamEvent } from './types.js';

/** At most this many continuations when the provider pauses a turn that is still searching. */
const MAX_CONTINUE = 2;

/** The request body for one call. Pure, so it can be tested without the network. */
export function anthropicParams(model: string, req: ModelRequest) {
  const tools: Anthropic.ToolUnion[] = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema as Anthropic.Tool.InputSchema }));
  if (req.webSearch) {
    tools.push({ type: 'web_search_20260318', name: 'web_search', max_uses: req.webSearch.maxUses, user_location: { type: 'approximate', timezone: req.webSearch.timeZone } });
  }
  return {
    model,
    max_tokens: req.maxTokens,
    system: [
      { type: 'text' as const, text: req.system, cache_control: { type: 'ephemeral' as const } },
      { type: 'text' as const, text: req.context },
    ],
    messages: req.messages as Anthropic.MessageParam[],
    ...(tools.length ? { tools, tool_choice: { type: 'auto' as const } } : {}),
    output_config: { effort: 'low' as const },
  };
}

/** The web pages the answer cites, in order, without repeats. */
export function sourcesOf(content: Anthropic.ContentBlock[]): Source[] {
  const out: Source[] = [];
  for (const b of content) {
    if (b.type !== 'text' || !b.citations) continue;
    for (const c of b.citations) {
      if (c.type === 'web_search_result_location' && !out.some((s) => s.url === c.url)) out.push({ title: c.title ?? '', url: c.url });
    }
  }
  return out;
}

export function anthropicProvider(apiKey: string, model: string): Provider {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 100_000 });
  return {
    id: 'anthropic',
    model,
    async *stream(req: ModelRequest, signal: AbortSignal): AsyncIterable<StreamEvent> {
      const base = anthropicParams(model, req);
      let messages = base.messages;
      const total = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, searches: 0 };
      let stop = 'end_turn';
      for (let round = 0; round <= MAX_CONTINUE; round++) {
        const stream = client.messages.stream({ ...base, messages }, { signal });
        for await (const ev of stream) {
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield { t: 'text', text: ev.delta.text };
        }
        const msg = await stream.finalMessage();
        for (const b of msg.content) {
          if (b.type === 'tool_use') yield { t: 'tool', name: b.name, input: b.input };
        }
        const sources = sourcesOf(msg.content);
        if (sources.length) yield { t: 'sources', items: sources };
        const u = msg.usage;
        total.input += u.input_tokens;
        total.cacheWrite += u.cache_creation_input_tokens ?? 0;
        total.cacheRead += u.cache_read_input_tokens ?? 0;
        total.output += u.output_tokens;
        total.searches += u.server_tool_use?.web_search_requests ?? 0;
        stop = msg.stop_reason ?? 'end_turn';
        // A paused turn goes back unchanged as the assistant's message; the provider resumes where it stopped.
        if (stop !== 'pause_turn') break;
        messages = [...messages, { role: 'assistant', content: msg.content }];
      }
      yield { t: 'done', stop, usage: total };
    },
  };
}
