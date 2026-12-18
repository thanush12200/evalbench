"use client";

import { useState } from "react";
import type { Cell, RunResult, Target } from "@/runner";
import type { Suite } from "@/suites/types";
import { cn } from "@/lib/utils";
import { ms, usd } from "./format";

function Dot({ cell }: { cell: Cell | undefined }) {
  const tone =
    !cell || cell.status === "waiting"
      ? "bg-muted-foreground/30"
      : cell.status === "running"
        ? "bg-sky-500 animate-pulse"
        : cell.status === "error"
          ? "bg-amber-500"
          : cell.status === "stopped"
            ? "bg-muted-foreground/50"
            : cell.score?.pass
              ? "bg-emerald-500"
              : "bg-rose-500";
  return <span className={cn("mt-1.5 size-2 flex-none rounded-full", tone)} />;
}

function label(cell: Cell | undefined): string {
  if (!cell || cell.status === "waiting") return "Waiting";
  if (cell.status === "running") return "Running";
  if (cell.status === "error") return "Failed to run";
  if (cell.status === "stopped") return "Stopped";
  return cell.score?.pass ? "Pass" : "Fail";
}

export function Arena({ suite, targets, result }: { suite: Suite; targets: Target[]; result: RunResult }) {
  const [open, setOpen] = useState<string | null>(null);
  const [onlyDisagreements, setOnlyDisagreements] = useState(false);

  const disagree = (caseId: string) => {
    const passes = targets
      .map((t) => result[t.id]?.[caseId])
      .filter((c) => c?.status === "done")
      .map((c) => Boolean(c?.score?.pass));
    return passes.includes(true) && passes.includes(false);
  };
  const cases = onlyDisagreements ? suite.cases.filter((c) => disagree(c.id)) : suite.cases;

  return (
    <section className="grid gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-bold">Answers, side by side</h2>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={onlyDisagreements} onChange={(e) => setOnlyDisagreements(e.target.checked)} />
          Only cases where models disagree
        </label>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full table-fixed text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="w-64 px-4 py-2 font-medium">Case</th>
              {targets.map((t) => (
                <th key={t.id} className="min-w-48 px-4 py-2 font-medium">
                  {t.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cases.length === 0 && (
              <tr>
                <td colSpan={targets.length + 1} className="px-4 py-6 text-center text-muted-foreground">
                  The models agree on every case so far.
                </td>
              </tr>
            )}
            {cases.map((c) => {
              const expanded = open === c.id;
              return (
                <tr
                  key={c.id}
                  className="cursor-pointer border-b align-top last:border-0 hover:bg-muted/40"
                  onClick={() => setOpen(expanded ? null : c.id)}
                  data-testid={`case-${c.id}`}
                >
                  <td className="px-4 py-3">
                    <div className={cn("text-foreground", !expanded && "line-clamp-2")}>{c.input}</div>
                    {expanded && (
                      <div className="mt-2 font-mono text-xs text-muted-foreground">Check: {JSON.stringify(c.check)}</div>
                    )}
                  </td>
                  {targets.map((t) => {
                    const cell = result[t.id]?.[c.id];
                    return (
                      <td key={t.id} className="px-4 py-3" data-status={label(cell)}>
                        <div className="flex gap-2">
                          <Dot cell={cell} />
                          <div className="min-w-0 flex-1">
                            <div className={cn("whitespace-pre-wrap break-words font-mono text-xs", !expanded && "line-clamp-3")}>
                              {cell?.status === "error" ? cell.error : cell?.output || (cell?.status === "running" ? "…" : "")}
                            </div>
                            {expanded && cell && (cell.status === "done" || cell.status === "error") && (
                              <div className="mt-2 grid gap-0.5 text-xs text-muted-foreground">
                                <span>
                                  {label(cell)}
                                  {cell.score ? `: ${cell.score.detail}` : ""}
                                </span>
                                <span>
                                  First word {ms(cell.firstTokenMs)}, full answer {ms(cell.totalMs)}
                                  {cell.usage ? `, ${cell.usage.inputTokens} in and ${cell.usage.outputTokens} out tokens` : ""}
                                  {cell.cost !== undefined ? `, ${usd(cell.cost)}` : ""}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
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
