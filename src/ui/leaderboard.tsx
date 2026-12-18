"use client";

import type { TargetSummary } from "@/runner/summary";
import { compare, holm } from "@/stats";
import { ms, pct, usd } from "./format";

type Tone = "best" | "tie" | "behind";

/** Compare every model with the top one, correcting for the number of comparisons made. */
function verdicts(sorted: TargetSummary[]): Map<string, { text: string; tone: Tone }> {
  const out = new Map<string, { text: string; tone: Tone }>();
  const scored = sorted.filter((s) => s.rate !== undefined);
  if (scored.length === 0) return out;
  const best = scored[0];
  out.set(best.targetId, { text: "Highest score", tone: "best" });
  const others = scored.slice(1);
  const adjusted = holm(others.map((s) => compare(best.byCase, s.byCase).p));
  others.forEach((s, i) => {
    const p = adjusted[i];
    out.set(
      s.targetId,
      p < 0.05
        ? { text: `Behind the top (p = ${p < 0.001 ? "<0.001" : p.toFixed(3)})`, tone: "behind" }
        : { text: "No clear difference from the top", tone: "tie" },
    );
  });
  return out;
}

export function Leaderboard({ rows, caseCount }: { rows: TargetSummary[]; caseCount: number }) {
  if (!rows.some((r) => r.rate !== undefined)) return null;
  const sorted = [...rows].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));
  const v = verdicts(sorted);
  const tied = [...v.values()].filter((x) => x.tone !== "behind").length;
  const incomplete = rows.some((r) => r.errors > 0);

  return (
    <section className="grid gap-3" aria-labelledby="result-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="result-heading" className="text-xl font-bold">
          Result
        </h2>
        <p className="text-sm text-muted-foreground">
          {tied > 1
            ? `${tied} models are too close to call on ${caseCount} cases.`
            : rows.length > 1
              ? "One model is clearly ahead on this test set."
              : ""}
        </p>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="px-4 py-2 font-medium">Model</th>
              <th scope="col" className="px-4 py-2 font-medium">Score</th>
              <th scope="col" className="w-56 px-4 py-2 font-medium">Likely range</th>
              <th scope="col" className="px-4 py-2 font-medium">First word</th>
              <th scope="col" className="px-4 py-2 font-medium">Full answer</th>
              <th scope="col" className="px-4 py-2 font-medium">Cost</th>
              <th scope="col" className="px-4 py-2 font-medium">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => {
              const verdict = v.get(s.targetId);
              return (
                <tr key={s.targetId} className="border-b last:border-0" data-testid={`row-${s.targetId}`}>
                  <th scope="row" className="px-4 py-3 text-left font-medium">{s.label}</th>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="font-semibold">{pct(s.rate)}</span>{" "}
                    <span className="text-muted-foreground">
                      {s.passes}/{s.scored}
                    </span>
                    {s.cutOff > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">{s.cutOff} cut off at the token limit</div>}
                    {s.errors > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">{s.errors} failed to run, not counted</div>}
                  </td>
                  <td className="px-4 py-3">
                    {s.rate !== undefined && (
                      <div className="flex items-center gap-2">
                        <div className="relative h-2 flex-1 rounded-full bg-muted" aria-hidden>
                          <div className="absolute inset-y-0 rounded-full bg-foreground/25" style={{ left: `${s.low * 100}%`, width: `${(s.high - s.low) * 100}%` }} />
                          <div className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground" style={{ left: `${s.rate * 100}%` }} />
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
                    {verdict && (
                      <span className={verdict.tone === "best" ? "font-medium text-emerald-700 dark:text-emerald-400" : verdict.tone === "tie" ? "text-muted-foreground" : ""}>
                        {verdict.text}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">How to read this</summary>
        <ul className="mt-2 grid list-disc gap-1 pl-5">
          <li>
            <b>Likely range</b> is where the true score probably lies (a 95% interval). Few cases give a wide range. When
            two ranges overlap a lot, the models may not really differ.
          </li>
          <li>
            <b>Verdict</b> compares each model with the top one, case by case, and allows for the number of models compared.
            "No clear difference" means the gap could be luck.
          </li>
          <li>Each case is run once. A model can answer differently on another run, and the range does not cover that.</li>
          <li>Times are medians and depend on your connection. First word includes any time the model spent reasoning.</li>
          {incomplete && <li>Cases that failed to run are left out of that model's score. Use "Retry failed cases" to fill them in.</li>}
        </ul>
      </details>
    </section>
  );
}
