import { median, wilson } from "@/stats";
import type { Suite } from "@/suites/types";
import type { RunResult, Target } from "./index";

export interface TargetSummary {
  targetId: string;
  label: string;
  /** Cases that finished and were scored. Errors and stopped cases are not counted. */
  scored: number;
  passes: number;
  rate: number | undefined;
  low: number;
  high: number;
  errors: number;
  /** Scored cases whose answer stopped at the token limit. */
  cutOff: number;
  pending: number;
  medianFirstTokenMs: number | undefined;
  medianTotalMs: number | undefined;
  cost: number | undefined;
  inputTokens: number;
  outputTokens: number;
  /** Case id to pass or fail, for paired comparison. */
  byCase: Record<string, boolean>;
}

export function summarise(result: RunResult, suite: Suite, targets: Target[]): TargetSummary[] {
  return targets.map((t) => {
    const cells = suite.cases.map((c) => result[t.id]?.[c.id]).filter((c) => c !== undefined);
    const done = cells.filter((c) => c.status === "done" && c.score);
    const passes = done.filter((c) => c.score?.pass).length;
    const [low, high] = wilson(passes, done.length);
    const costs = done.map((c) => c.cost).filter((x): x is number => x !== undefined);
    const byCase: Record<string, boolean> = {};
    for (const c of done) byCase[c.caseId] = Boolean(c.score?.pass);
    return {
      targetId: t.id,
      label: t.label,
      scored: done.length,
      passes,
      rate: done.length ? passes / done.length : undefined,
      low,
      high,
      errors: cells.filter((c) => c.status === "error").length,
      cutOff: done.filter((c) => c.cutOff).length,
      pending: cells.filter((c) => c.status === "waiting" || c.status === "running").length,
      medianFirstTokenMs: median(done.map((c) => c.firstTokenMs).filter((x): x is number => x !== undefined)),
      medianTotalMs: median(done.map((c) => c.totalMs).filter((x): x is number => x !== undefined)),
      // Cost is shown only when every scored case has one; a partial sum would understate it.
      cost: costs.length === done.length && done.length > 0 ? costs.reduce((a, b) => a + b, 0) : undefined,
      inputTokens: done.reduce((n, c) => n + (c.usage?.inputTokens ?? 0), 0),
      outputTokens: done.reduce((n, c) => n + (c.usage?.outputTokens ?? 0), 0),
      byCase,
    };
  });
}
