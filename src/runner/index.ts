import { costOf, type Msg, type Price, type Provider, type ToolCall, type Usage } from "@/core/types";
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
  const signal = opts.signal ?? new AbortController().signal;
  const messages: Msg[] = [];
  if (suite.system) messages.push({ role: "system", content: suite.system });
  messages.push({ role: "user", content: c.input });

  cell.status = "running";
  opts.onCell?.({ ...cell });
  const started = now();
  let refused = false;
  try {
    for await (const ev of target.provider.chat({ model: target.model, messages, tools: suite.tools }, target.key, signal)) {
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
        refused = ev.stop === "refusal";
      }
    }
    cell.totalMs = now() - started;
    cell.cost = costOf(cell.usage, target.price);
    cell.score = refused ? { pass: false, detail: "The model declined to answer" } : scoreText(cell.output, c.check);
    cell.status = "done";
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
      result[t.id][c.id] = emptyCell(t.id, c.id);
      opts.onCell?.({ ...result[t.id][c.id] });
    }
  }
  const perTarget = Math.max(1, opts.perTarget ?? 3);
  await Promise.all(
    opts.targets.map(async (t) => {
      const queue = [...opts.suite.cases];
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
