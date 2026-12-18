import { costOf, DEFAULT_SETTINGS, type Msg, type Price, type Provider, type Settings, type ToolCall, type Usage } from "@/core/types";
import { ProviderError } from "@/providers/sse";
import { scoreText, type Score } from "@/scorers";
import type { Case, Suite } from "@/suites/types";

/** One model being tested. */
export interface Target {
  /** Unique within a run, for example "anthropic/claude-opus-5-5". */
  id: string;
  provider: Provider;
  model: string;
  label: string;
  key?: string;
  price?: Price;
  /** Left out means the shared defaults. */
  settings?: Settings;
}

export type CellStatus = "waiting" | "running" | "done" | "error" | "stopped";

/** The result of one model on one case. */
export interface Cell {
  targetId: string;
  caseId: string;
  status: CellStatus;
  output: string;
  toolCalls: ToolCall[];
  score?: Score;
  error?: string;
  /** Milliseconds until the first piece of the answer arrived. */
  firstTokenMs?: number;
  totalMs?: number;
  usage?: Usage;
  cost?: number;
  /** The answer stopped at the token limit. */
  cutOff?: boolean;
  /** How many times the call was made, counting retries. */
  attempts?: number;
}

export interface RunOptions {
  suite: Suite;
  targets: Target[];
  /** How many cases to run at once for each model. */
  perTarget?: number;
  signal?: AbortSignal;
  onCell?: (cell: Cell) => void;
  /** Injected in tests. */
  now?: () => number;
  /** An earlier result to build on. Cells not chosen by `only` are kept as they are. */
  previous?: RunResult;
  /** Run only the cells this returns true for. Used to retry the cases that failed to run. */
  only?: (targetId: string, caseId: string) => boolean;
  /** Waits between retries. Injected in tests. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

const MAX_ATTEMPTS = 4;

function retryable(err: unknown): boolean {
  if (err instanceof ProviderError) return err.status === 429 || (err.status !== undefined && err.status >= 500);
  // A dropped connection surfaces as a TypeError from fetch.
  return err instanceof TypeError;
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Stopped", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export type RunResult = Record<string, Record<string, Cell>>;

function emptyCell(targetId: string, caseId: string): Cell {
  return { targetId, caseId, status: "waiting", output: "", toolCalls: [] };
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException ? err.name === "AbortError" : err instanceof Error && err.name === "AbortError";
}

async function runCase(suite: Suite, c: Case, target: Target, opts: RunOptions, cell: Cell): Promise<void> {
  const now = opts.now ?? (() => performance.now());
  const sleep = opts.sleep ?? defaultSleep;
  const signal = opts.signal ?? new AbortController().signal;
  const settings = target.settings ?? DEFAULT_SETTINGS;
  const messages: Msg[] = [];
  if (suite.system) messages.push({ role: "system", content: suite.system });
  messages.push({ role: "user", content: c.input });

  cell.status = "running";
  opts.onCell?.({ ...cell });
  let started = now();
  try {
    for (let attempt = 1; ; attempt++) {
      cell.attempts = attempt;
      started = now();
      let stop: string = "end";
      try {
        const request = {
          model: target.model,
          messages,
          tools: suite.tools,
          maxTokens: settings.maxTokens,
          temperature: settings.temperature,
          effort: settings.effort,
        };
        for await (const ev of target.provider.chat(request, target.key, signal)) {
          if (ev.type === "text") {
            if (cell.firstTokenMs === undefined) cell.firstTokenMs = now() - started;
            cell.output += ev.text;
            opts.onCell?.({ ...cell });
          } else if (ev.type === "tool_call") {
            if (cell.firstTokenMs === undefined) cell.firstTokenMs = now() - started;
            cell.toolCalls.push(ev.call);
          } else if (ev.type === "usage") {
            cell.usage = ev.usage;
          } else if (ev.type === "done") {
            stop = ev.stop;
          }
        }
        cell.totalMs = now() - started;
        cell.cost = costOf(cell.usage, target.price);
        cell.cutOff = stop === "length" || undefined;
        if (stop === "refusal") {
          cell.score = { pass: false, detail: "The model declined to answer" };
        } else {
          const score = scoreText(cell.output, c.check);
          // A cut-off answer is kept as a fail, but with its real cause, so it is not mistaken for a wrong answer.
          cell.score = !score.pass && cell.cutOff ? { pass: false, detail: "Cut off at the token limit before a passing answer" } : score;
        }
        cell.status = "done";
        break;
      } catch (err) {
        // Retrying after part of an answer arrived would mix two answers, so only a clean failure is retried.
        const clean = cell.output === "" && cell.toolCalls.length === 0;
        if (attempt < MAX_ATTEMPTS && clean && retryable(err) && !signal.aborted) {
          const asked = err instanceof ProviderError ? err.retryAfterMs : undefined;
          await sleep(asked ?? Math.min(8000, 1000 * 2 ** (attempt - 1)), signal);
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    cell.totalMs = now() - started;
    if (isAbort(err) || signal.aborted) {
      cell.status = "stopped";
    } else {
      // A failed call is reported as an error, never as a wrong answer, so it cannot drag a score down.
      cell.status = "error";
      cell.error = err instanceof Error ? err.message : String(err);
    }
  }
  opts.onCell?.({ ...cell });
}

/** Run every case against every model. Models run side by side; each runs `perTarget` cases at a time. */
export async function runSuite(opts: RunOptions): Promise<RunResult> {
  const result: RunResult = {};
  for (const t of opts.targets) {
    result[t.id] = {};
    for (const c of opts.suite.cases) {
      const kept = opts.previous?.[t.id]?.[c.id];
      const rerun = !opts.only || opts.only(t.id, c.id);
      result[t.id][c.id] = kept && !rerun ? kept : emptyCell(t.id, c.id);
      opts.onCell?.({ ...result[t.id][c.id] });
    }
  }
  const perTarget = Math.max(1, opts.perTarget ?? 3);
  await Promise.all(
    opts.targets.map(async (t) => {
      const queue = opts.suite.cases.filter((c) => result[t.id][c.id].status === "waiting");
      const worker = async () => {
        for (;;) {
          const c = queue.shift();
          if (!c) return;
          const cell = result[t.id][c.id];
          if (opts.signal?.aborted) {
            cell.status = "stopped";
            opts.onCell?.({ ...cell });
            continue;
          }
          await runCase(opts.suite, c, t, opts, cell);
        }
      };
      await Promise.all(Array.from({ length: Math.min(perTarget, queue.length) }, worker));
    }),
  );
  return result;
}
