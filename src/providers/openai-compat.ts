import type { ChatRequest, ModelInfo, Msg, Provider, StopReason, StreamEvent, ToolCall } from "@/core/types";
import { DEFAULT_SETTINGS } from "@/core/types";
import { httpError, ProviderError, sseData } from "./sse";

// Ids that name something other than a chat model.
const NOT_CHAT = /embed|whisper|tts|dall-e|image|moderation|audio|transcri|rerank|guard|speech|realtime/i;

interface Options {
  id: string;
  label: string;
  baseUrl: string;
  /** Name of the max-output-tokens field this service expects. */
  maxTokensField?: "max_tokens" | "max_completion_tokens";
}

function toWire(messages: Msg[]) {
  return messages.map((m) => {
    if (m.role === "tool") return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    if (m.role === "assistant" && m.toolCalls?.length) {
      return {
        role: "assistant",
        content: m.content || null,
        tool_calls: m.toolCalls.map((c) => ({
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });
}

function mapStop(reason: string | null | undefined): StopReason {
  if (reason === "tool_calls" || reason === "function_call") return "tool_use";
  if (reason === "length") return "length";
  if (reason === "content_filter") return "refusal";
  return "end";
}

function parseArgs(raw: string): unknown {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    // Kept as text so the scorer can report that the arguments were not valid JSON.
    return { __invalid_json: raw };
  }
}

/** Any service that speaks the OpenAI chat-completions format. */
export function openAICompat(opts: Options): Provider {
  const host = new URL(opts.baseUrl).host;
  const headers = (key: string | undefined) => ({
    "content-type": "application/json",
    ...(key ? { authorization: `Bearer ${key}` } : {}),
  });

  return {
    id: opts.id,
    label: opts.label,
    needsKey: true,
    host,

    async listModels(key) {
      const res = await fetch(`${opts.baseUrl}/models`, { headers: headers(key) });
      if (!res.ok) throw await httpError(res, opts.label);
      const json = (await res.json()) as { data?: Array<Record<string, unknown>> };
      const out: ModelInfo[] = [];
      for (const m of json.data ?? []) {
        const id = String(m.id ?? "").replace(/^models\//, "");
        if (!id || NOT_CHAT.test(id)) continue;
        const pricing = m.pricing as { prompt?: string; completion?: string } | undefined;
        const input = pricing?.prompt !== undefined ? Number(pricing.prompt) * 1_000_000 : NaN;
        const output = pricing?.completion !== undefined ? Number(pricing.completion) * 1_000_000 : NaN;
        out.push({
          id,
          label: typeof m.name === "string" ? m.name : id,
          price: Number.isFinite(input) && Number.isFinite(output) ? { input, output } : undefined,
        });
      }
      return out.sort((a, b) => a.id.localeCompare(b.id));
    },

    async *chat(req: ChatRequest, key, signal): AsyncIterable<StreamEvent> {
      const body: Record<string, unknown> = {
        model: req.model,
        messages: toWire(req.messages),
        stream: true,
        stream_options: { include_usage: true },
        [opts.maxTokensField ?? "max_tokens"]: req.maxTokens ?? DEFAULT_SETTINGS.maxTokens,
      };
      if (req.temperature !== undefined) body.temperature = req.temperature;
      if (req.effort !== undefined) body.reasoning_effort = req.effort;
      if (req.tools?.length) {
        body.tools = req.tools.map((t) => ({
          type: "function",
          function: { name: t.name, description: t.description, parameters: t.parameters },
        }));
      }
      const res = await fetch(`${opts.baseUrl}/chat/completions`, {
        method: "POST",
        headers: headers(key),
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw await httpError(res, opts.label);

      // Tool calls arrive in pieces, keyed by index.
      const partial = new Map<number, { id: string; name: string; args: string }>();
      let stop: StopReason = "end";

      for await (const data of sseData(res)) {
        if (data === "[DONE]") break;
        let chunk: {
          choices?: Array<{
            delta?: {
              content?: string | null;
              tool_calls?: Array<{ index?: number; id?: string; function?: { name?: string; arguments?: string } }>;
            };
            finish_reason?: string | null;
          }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
          error?: { message?: string; code?: number | string } | string;
        };
        try {
          chunk = JSON.parse(data);
        } catch {
          continue;
        }
        // Some services report a failure inside the stream with a 200 status. It must not read as an empty answer.
        if (chunk.error) {
          const e = chunk.error;
          const message = typeof e === "string" ? e : (e.message ?? "unknown error");
          const code = typeof e === "string" ? undefined : Number(e.code);
          throw new ProviderError(`${opts.label} failed mid-answer: ${message}`, Number.isFinite(code) ? code : 502);
        }
        const choice = chunk.choices?.[0];
        if (choice?.delta?.content) yield { type: "text", text: choice.delta.content };
        for (const tc of choice?.delta?.tool_calls ?? []) {
          const i = tc.index ?? 0;
          const cur = partial.get(i) ?? { id: "", name: "", args: "" };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name += tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          partial.set(i, cur);
        }
        if (choice?.finish_reason) stop = mapStop(choice.finish_reason);
        if (chunk.usage) {
          yield {
            type: "usage",
            usage: {
              inputTokens: chunk.usage.prompt_tokens ?? 0,
              outputTokens: chunk.usage.completion_tokens ?? 0,
            },
          };
        }
      }

      const calls: ToolCall[] = [...partial.entries()]
        .sort(([a], [b]) => a - b)
        .map(([i, c]) => ({ id: c.id || `call_${i}`, name: c.name, args: parseArgs(c.args) }));
      for (const call of calls) yield { type: "tool_call", call };
      yield { type: "done", stop: calls.length ? "tool_use" : stop };
    },
  };
}
