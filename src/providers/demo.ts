import type { ChatRequest, ModelInfo, Provider, StreamEvent } from "@/core/types";
import { BUILTIN_SUITES } from "@/suites/builtin";

// Scripted stand-ins so the page can be tried with no key. They are not models:
// each looks the question up and answers correctly a fixed share of the time.
const SKILL: Record<string, number> = { "demo-careful": 93, "demo-hasty": 67, "demo-guesser": 40 };

const MODELS: ModelInfo[] = [
  { id: "demo-careful", label: "Demo: careful (scripted)", price: { input: 3, output: 15 } },
  { id: "demo-hasty", label: "Demo: hasty (scripted)", price: { input: 0.5, output: 2 } },
  { id: "demo-guesser", label: "Demo: guesser (scripted)", price: { input: 0.1, output: 0.4 } },
];

const answers = new Map<string, string>();
for (const suite of BUILTIN_SUITES) for (const c of suite.cases) if (c.sample) answers.set(c.input, c.sample);

/** Let a pasted test set work with the demo models too. */
export function teachDemo(pairs: Array<{ input: string; sample: string }>): void {
  for (const p of pairs) if (p.sample) answers.set(p.input, p.sample);
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

let delayMs = 35;
/** Tests set this to 0. */
export function setDemoDelay(ms: number): void {
  delayMs = ms;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (ms <= 0) return resolve();
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException("Stopped", "AbortError"));
    };
    const t = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });

export const demo: Provider = {
  id: "demo",
  label: "Demo (no key)",
  needsKey: false,

  async listModels() {
    return MODELS;
  },

  async *chat(req: ChatRequest, _key, signal): AsyncIterable<StreamEvent> {
    const question = [...req.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const known = answers.get(question);
    const roll = hash(`${req.model}|${question}`) % 100;
    const right = known !== undefined && roll < (SKILL[req.model] ?? 50);
    const reply = right ? (known as string) : "I am not sure.";
    // Slower models think longer before the first word, so the speed columns have something to show.
    await sleep(delayMs * (req.model === "demo-careful" ? 14 : req.model === "demo-hasty" ? 6 : 3), signal);
    for (const word of reply.split(/(?<=\s)/)) {
      yield { type: "text", text: word };
      await sleep(delayMs, signal);
    }
    const inputTokens = Math.ceil(req.messages.reduce((n, m) => n + m.content.length, 0) / 4);
    yield { type: "usage", usage: { inputTokens, outputTokens: Math.max(1, Math.ceil(reply.length / 4)) } };
    yield { type: "done", stop: "end" };
  },
};
