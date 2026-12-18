"use client";

import { useState } from "react";
import type { Cell, RunResult } from "@/runner";
import { describeCall, describeExpectation } from "@/suites/describe";
import type { Suite } from "@/suites/types";
import { cn } from "@/lib/utils";
import { ms, usd } from "./format";
import type { ModelView } from "./record";

type Kind = "waiting" | "running" | "error" | "stopped" | "cutoff" | "pass" | "fail";

function kindOf(cell: Cell | undefined): Kind {
  if (!cell || cell.status === "waiting") return "waiting";
  if (cell.status === "running") return "running";
  if (cell.status === "error") return "error";
  if (cell.status === "stopped") return "stopped";
  if (cell.score?.pass) return "pass";
  return cell.cutOff ? "cutoff" : "fail";
}

const LABEL: Record<Kind, string> = {
  waiting: "Waiting",
  running: "Running",
  error: "Failed to run",
  stopped: "Stopped",
  cutoff: "Cut off",
  pass: "Pass",
  fail: "Fail",
};

const TONE: Record<Kind, string> = {
  waiting: "text-muted-foreground",
  running: "text-sky-700 dark:text-sky-400",
  error: "text-amber-700 dark:text-amber-400",
  stopped: "text-muted-foreground",
  cutoff: "text-amber-700 dark:text-amber-400",
  pass: "text-emerald-700 dark:text-emerald-400",
  fail: "text-rose-700 dark:text-rose-400",
};

// A mark as well as a colour, so the result does not depend on seeing colour.
const MARK: Record<Kind, string> = { waiting: "·", running: "…", error: "!", stopped: "–", cutoff: "✂", pass: "✓", fail: "✗" };

export function Arena({ suite, models, result }: { suite: Suite; models: ModelView[]; result: RunResult }) {
  const [open, setOpen] = useState<string | null>(null);
  const [onlyDisagreements, setOnlyDisagreements] = useState(false);

  const disagree = (caseId: string) => {
    const passes = models
      .map((m) => result[m.id]?.[caseId])
      .filter((c) => c?.status === "done")
      .map((c) => Boolean(c?.score?.pass));
    return passes.includes(true) && passes.includes(false);
  };
  const cases = onlyDisagreements ? suite.cases.filter((c) => disagree(c.id)) : suite.cases;

  return (
    <section className="grid gap-3" aria-labelledby="answers-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="answers-heading" className="text-xl font-bold">
          Answers, side by side
        </h2>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={onlyDisagreements} onChange={(e) => setOnlyDisagreements(e.target.checked)} />
          Only cases where models disagree
        </label>
      </div>
      <p className="text-sm text-muted-foreground">Select a case to see the full answers and why each passed or failed.</p>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full table-fixed text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="w-64 px-4 py-2 font-medium">Case</th>
              {models.map((m) => (
                <th scope="col" key={m.id} className="w-56 px-4 py-2 font-medium">
                  {m.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cases.length === 0 && (
              <tr>
                <td colSpan={models.length + 1} className="px-4 py-6 text-center text-muted-foreground">
                  The models agree on every case so far.
                </td>
              </tr>
            )}
            {cases.map((c) => {
              const expanded = open === c.id;
              return (
                <tr key={c.id} className={cn("border-b align-top last:border-0", expanded && "bg-muted/40")} data-testid={`case-${c.id}`}>
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      className="w-full rounded text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => setOpen(expanded ? null : c.id)}
                    >
                      <span className={cn(!expanded && "line-clamp-2")}>{c.input}</span>
                    </button>
                    {expanded && (
                      <div className="mt-2 grid gap-1 text-xs text-muted-foreground">
                        <span className="font-mono">Expected: {describeExpectation(c)}</span>
                        {c.note && <span>{c.note}</span>}
                      </div>
                    )}
                  </th>
                  {models.map((m) => {
                    const cell = result[m.id]?.[c.id];
                    const kind = kindOf(cell);
                    return (
                      <td key={m.id} className="px-4 py-3" data-status={LABEL[kind]}>
                        <div className={cn("flex items-center gap-1.5 text-xs font-medium", TONE[kind])}>
                          <span aria-hidden className={cn(kind === "running" && "animate-pulse")}>
                            {MARK[kind]}
                          </span>
                          {LABEL[kind]}
                        </div>
                        {cell && cell.toolCalls.length > 0 && (
                          <ol className={cn("mt-1 grid gap-0.5 font-mono text-xs", !expanded && "line-clamp-3")} aria-label="Tool calls">
                            {cell.toolCalls.map((tc, i) => (
                              <li key={`${tc.id}-${i}`} className="break-words">
                                <span aria-hidden className="text-muted-foreground">
                                  →{" "}
                                </span>
                                {describeCall({ name: tc.name, args: (tc.args ?? {}) as Record<string, unknown> })}
                              </li>
                            ))}
                          </ol>
                        )}
                        <div className={cn("mt-1 whitespace-pre-wrap break-words font-mono text-xs", !expanded && "line-clamp-3")}>
                          {cell?.status === "error" ? cell.error : cell?.output}
                        </div>
                        {expanded && cell && (cell.status === "done" || cell.status === "error") && (
                          <div className="mt-2 grid gap-0.5 text-xs text-muted-foreground">
                            {cell.score && <span>{cell.score.detail}</span>}
                            <span>
                              First word {ms(cell.firstTokenMs)}, full answer {ms(cell.totalMs)}
                              {cell.usage ? `, ${cell.usage.inputTokens} in and ${cell.usage.outputTokens} out tokens` : ""}
                              {cell.cost !== undefined ? `, ${usd(cell.cost)}` : ""}
                              {cell.steps && cell.steps > 1 ? `, ${cell.steps} turns` : ""}
                            </span>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
