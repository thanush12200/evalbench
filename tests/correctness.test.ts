// One test per review finding. Each failed before its fix.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Provider, StreamEvent } from "@/core/types";
import { openAICompat } from "@/providers/openai-compat";
import { ProviderError } from "@/providers/sse";
import { runSuite, type Target } from "@/runner";
import { summarise } from "@/runner/summary";
import { cleanAnswer, scoreText } from "@/scorers";
import { holm } from "@/stats";
import type { Suite } from "@/suites/types";

afterEach(() => vi.unstubAllGlobals());

function sse(lines: unknown[]): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(ctl) {
      for (const l of lines) ctl.enqueue(enc.encode(typeof l === "string" ? l : `data: ${JSON.stringify(l)}\n\n`));
      ctl.close();
    },
  });
  return new Response(body, { status: 200 });
}

async function collect(it: AsyncIterable<StreamEvent>): Promise<StreamEvent[]> {
  const out: StreamEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

const one: Suite = {
  id: "one",
  name: "One",
  description: "",
  cases: [{ kind: "text", id: "c", input: "q", check: { type: "exact", value: "43" }, sample: "43" }],
};

function provider(chat: Provider["chat"]): Provider {
  return { id: "p", label: "P", needsKey: false, listModels: async () => [], chat };
}
const target = (p: Provider): Target => ({ id: "t", provider: p, model: "m", label: "t", settings: { maxTokens: 100 } });
const noWait = async () => {};

describe("finding 1: an error inside the stream", () => {
  it("is raised, not read as an empty answer", async () => {
    const p = openAICompat({ id: "x", label: "X", baseUrl: "https://example.test/v1" });
    vi.stubGlobal("fetch", vi.fn(async () => sse([{ error: { message: "upstream overloaded", code: 502 } }, "data: [DONE]\n\n"])));
    await expect(collect(p.chat({ model: "m", messages: [] }, "k", new AbortController().signal))).rejects.toThrow(/upstream overloaded/);
  });
});

describe("finding 2: an answer cut off at the token limit", () => {
  it("is flagged as cut off and says so in the reason", async () => {
    const p = provider(async function* () {
      yield { type: "text", text: "Let me think about" };
      yield { type: "done", stop: "length" };
    });
    const result = await runSuite({ suite: one, targets: [target(p)] });
    expect(result.t.c.cutOff).toBe(true);
    expect(result.t.c.score).toEqual({ pass: false, detail: "Cut off at the token limit before a passing answer" });
    expect(summarise(result, one, [target(p)])[0].cutOff).toBe(1);
  });
  it("still passes when the cut-off text already contains a passing answer", async () => {
    const p = provider(async function* () {
      yield { type: "text", text: "43" };
      yield { type: "done", stop: "length" };
    });
    const result = await runSuite({ suite: one, targets: [target(p)] });
    expect(result.t.c.score?.pass).toBe(true);
  });
  it("sends every provider the same token limit from the model's settings", async () => {
    const seen: Array<number | undefined> = [];
    const p = provider(async function* (req) {
      seen.push(req.maxTokens);
      yield { type: "done", stop: "end" };
    });
    await runSuite({ suite: one, targets: [target(p)] });
    expect(seen).toEqual([100]);
  });
});

describe("finding 3: rate limits and server errors", () => {
  it("retries and then scores the answer", async () => {
    let calls = 0;
    const p = provider(async function* () {
      calls++;
      if (calls < 3) throw new ProviderError("slow down", 429);
      yield { type: "text", text: "43" };
      yield { type: "done", stop: "end" };
    });
    const result = await runSuite({ suite: one, targets: [target(p)], sleep: noWait });
    expect(calls).toBe(3);
    expect(result.t.c.status).toBe("done");
    expect(result.t.c.attempts).toBe(3);
    expect(result.t.c.score?.pass).toBe(true);
  });
  it("gives up after four tries and reports the error", async () => {
    let calls = 0;
    const p = provider(async function* () {
      calls++;
      throw new ProviderError("down", 503);
    });
    const result = await runSuite({ suite: one, targets: [target(p)], sleep: noWait });
    expect(calls).toBe(4);
    expect(result.t.c.status).toBe("error");
  });
  it("does not retry a refused key", async () => {
    let calls = 0;
    const p = provider(async function* () {
      calls++;
      throw new ProviderError("bad key", 401);
    });
    await runSuite({ suite: one, targets: [target(p)], sleep: noWait });
    expect(calls).toBe(1);
  });
  it("does not retry once part of an answer has arrived", async () => {
    let calls = 0;
    const p = provider(async function* () {
      calls++;
      yield { type: "text", text: "4" };
      throw new ProviderError("dropped", 502);
    });
    const result = await runSuite({ suite: one, targets: [target(p)], sleep: noWait });
    expect(calls).toBe(1);
    expect(result.t.c.status).toBe("error");
  });
  it("waits as long as the provider asks", async () => {
    const waits: number[] = [];
    let calls = 0;
    const p = provider(async function* () {
      calls++;
      if (calls === 1) throw new ProviderError("slow down", 429, 7000);
      yield { type: "text", text: "43" };
      yield { type: "done", stop: "end" };
    });
    await runSuite({ suite: one, targets: [target(p)], sleep: async (ms) => void waits.push(ms) });
    expect(waits).toEqual([7000]);
  });
});

describe("finding 4: answers are cleaned before they are checked", () => {
  const exact = { type: "exact" as const, value: "43" };
  it("ignores markdown emphasis", () => {
    expect(scoreText("**43**", exact).pass).toBe(true);
    expect(scoreText("`43`", exact).pass).toBe(true);
  });
  it("ignores a reasoning block from an open model", () => {
    expect(scoreText("<think>17 + 26... carry the 1</think>\n43", exact).pass).toBe(true);
    expect(cleanAnswer("<think>never closed")).toBe("");
  });
  it("accepts a common lead-in and a final line", () => {
    expect(scoreText("The answer is 43.", exact).pass).toBe(true);
    expect(scoreText("Answer: 43", exact).pass).toBe(true);
    expect(scoreText("17 + 26 = 43\nFinal answer: 43", exact).pass).toBe(true);
  });
  it("still fails an answer that only mentions the value in passing", () => {
    expect(scoreText("It could be 43 or 44", exact).pass).toBe(false);
    expect(scoreText("43 is wrong; it is 44", exact).pass).toBe(false);
  });
});

describe("finding 5: contains and any_of match whole words", () => {
  it("does not find 43 inside 143 or no inside not", () => {
    expect(scoreText("143", { type: "contains", value: "43" }).pass).toBe(false);
    expect(scoreText("It is not open", { type: "any_of", values: ["no"] }).pass).toBe(false);
  });
  it("finds the word next to punctuation, and in Kannada", () => {
    expect(scoreText("(43).", { type: "contains", value: "43" }).pass).toBe(true);
    expect(scoreText("ರಾಜಧಾನಿ ಬೆಂಗಳೂರು.", { type: "contains", value: "ಬೆಂಗಳೂರು" }).pass).toBe(true);
    expect(scoreText("ಬೆಂಗಳೂರುಗಳು", { type: "contains", value: "ಬೆಂಗಳೂರು" }).pass).toBe(false);
  });
  it("can be told to match inside words", () => {
    expect(scoreText("143", { type: "contains", value: "43", partial: true }).pass).toBe(true);
  });
});

describe("finding 7: many comparisons", () => {
  it("adjusts p-values with Holm's method (worked example)", () => {
    // Sorted 0.01, 0.03, 0.04 with m = 3: 0.03, max(0.03, 0.06) = 0.06, max(0.06, 0.04) = 0.06.
    const adj = holm([0.04, 0.01, 0.03]);
    expect(adj[1]).toBeCloseTo(0.03, 10);
    expect(adj[2]).toBeCloseTo(0.06, 10);
    expect(adj[0]).toBeCloseTo(0.06, 10);
  });
  it("never goes above 1 and leaves a single value alone", () => {
    expect(holm([0.6, 0.7])).toEqual([1, 1]);
    expect(holm([0.02])).toEqual([0.02]);
  });
});

describe("finding 8: model lists", () => {
  it("leaves out models that cannot chat", async () => {
    const p = openAICompat({ id: "x", label: "X", baseUrl: "https://example.test/v1" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [{ id: "gpt-x" }, { id: "text-embedding-3-small" }, { id: "whisper-1" }, { id: "tts-1" }, { id: "omni-moderation-latest" }, { id: "dall-e-3" }, { id: "llama-guard-4" }],
        }),
      ),
    );
    expect((await p.listModels("k")).map((m) => m.id)).toEqual(["gpt-x"]);
  });
});

describe("settings", () => {
  it("passes temperature and effort through to the provider", async () => {
    const fetchMock = vi.fn(async () => sse(["data: [DONE]\n\n"]));
    vi.stubGlobal("fetch", fetchMock);
    const p = openAICompat({ id: "x", label: "X", baseUrl: "https://example.test/v1" });
    await runSuite({ suite: one, targets: [{ id: "t", provider: p, model: "m", label: "t", key: "k", settings: { maxTokens: 500, temperature: 0, effort: "low" } }] });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ max_tokens: 500, temperature: 0, reasoning_effort: "low" });
  });
});
