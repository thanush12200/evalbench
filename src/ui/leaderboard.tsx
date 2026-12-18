"use client";

import type { TargetSummary } from "@/runner/summary";
import { compare } from "@/stats";
import { ms, pct, usd } from "./format";

function verdict(best: TargetSummary, s: TargetSummary): { text: string; tone: "best" | "tie" | "behind" } {
  if (s.targetId === best.targetId) return { text: "Highest score", tone: "best" };
  const c = compare(best.byCase, s.byCase);
  if (c.winner === "none") return { text: "No clear difference from the top", tone: "tie" };
  return { text: `Behind the top (p = ${c.p < 0.001 ? "<0.001" : c.p.toFixed(3)})`, tone: "behind" };
}

export function Leaderboard({ rows }: { rows: TargetSummary[] }) {
  const scored = rows.filter((r) => r.rate !== undefined);
  if (scored.length === 0) return null;
  const sorted = [...rows].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
  const best = sorted[0];
  const tied = sorted.filter((s) => s.rate !== undefined && verdict(best, s).tone !== "behind").length;

  return (
    <section className="grid gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-xl font-bold">Result</h2>
        {tied > 1 && (
          <p className="text-sm text-muted-foreground">
            {tied} models are too close to call on this many cases.
          </p>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="px-4 py-2 font-medium">Model</th>
              <th className="px-4 py-2 font-medium">Score</th>
              <th className="px-4 py-2 font-medium w-56">Likely range</th>
              <th className="px-4 py-2 font-medium">First word</th>
              <th className="px-4 py-2 font-medium">Full answer</th>
              <th className="px-4 py-2 font-medium">Cost</th>
              <th className="px-4 py-2 font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => {
              const v = s.rate === undefined ? undefined : verdict(best, s);
              return (
                <tr key={s.targetId} className="border-b last:border-0" data-testid={`row-${s.targetId}`}>
                  <td className="px-4 py-3 font-medium">{s.label}</td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="font-semibold">{pct(s.rate)}</span>{" "}
                    <span className="text-muted-foreground">
                      {s.passes}/{s.scored}
                    </span>
                    {s.errors > 0 && <span className="ml-2 text-amber-600">{s.errors} failed to run</span>}
                  </td>
                  <td className="px-4 py-3">
                    {s.rate !== undefined && (
                      <div className="flex items-center gap-2">
                        <div className="relative h-2 flex-1 rounded-full bg-muted">
                          <div
                            className="absolute inset-y-0 rounded-full bg-foreground/25"
                            style={{ left: `${s.low * 100}%`, width: `${(s.high - s.low) * 100}%` }}
                          />
                          <div
                            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground"
                            style={{ left: `${s.rate * 100}%` }}
                          />
                        </div>
                        <span className="w-20 text-xs tabular-nums text-muted-foreground">
                          {pct(s.low)} to {pct(s.high)}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{ms(s.medianFirstTokenMs)}</td>
                  <td className="px-4 py-3 tabular-nums">{ms(s.medianTotalMs)}</td>
                  <td className="px-4 py-3 tabular-nums">{usd(s.cost)}</td>
                  <td className="px-4 py-3">
                    {v && (
                      <span
                        className={
                          v.tone === "best"
                            ? "font-medium text-emerald-700 dark:text-emerald-400"
                            : v.tone === "tie"
                              ? "text-muted-foreground"
                              : "text-foreground"
                        }
                      >
                        {v.text}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        The likely range is a 95% interval: with few cases it is wide, and two models whose ranges overlap may not
        really differ. Times are medians. A case that failed to run is left out of the score.
      </p>
    </section>
  );
}
