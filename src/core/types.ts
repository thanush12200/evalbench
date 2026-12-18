// Shared shapes. Everything else in the app speaks these.

export type Role = "system" | "user" | "assistant" | "tool";

export interface ToolDef {
  name: string;
  description: string;
  /** JSON Schema for the arguments object. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  args: unknown;
}

export interface Msg {
  role: Role;
  content: string;
  /** Tool calls the assistant made in this turn. */
  toolCalls?: ToolCall[];
  /** For role "tool": which call this result answers. */
  toolCallId?: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export type StopReason = "end" | "tool_use" | "length" | "refusal" | "error";

export type StreamEvent =
  | { type: "text"; text: string }
  | { type: "tool_call"; call: ToolCall }
  | { type: "usage"; usage: Usage }
  | { type: "done"; stop: StopReason };

export interface ChatRequest {
  model: string;
  messages: Msg[];
  tools?: ToolDef[];
  maxTokens?: number;
}

/** Price in US dollars per one million tokens. */
export interface Price {
  input: number;
  output: number;
}

export interface ModelInfo {
  id: string;
  label: string;
  price?: Price;
}

export interface Provider {
  id: string;
  label: string;
  /** False for providers that run with no key (demo, in-browser). */
  needsKey: boolean;
  /** Where a key is sent. Shown to the visitor before they paste one. */
  host?: string;
  listModels(key: string | undefined): Promise<ModelInfo[]>;
  chat(req: ChatRequest, key: string | undefined, signal: AbortSignal): AsyncIterable<StreamEvent>;
}

export function costOf(usage: Usage | undefined, price: Price | undefined): number | undefined {
  if (!usage || !price) return undefined;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
