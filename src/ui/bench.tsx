"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ModeToggle } from "@/components/mode-toggle";
import { Button } from "@/components/ui/button";
import { demo } from "@/providers/demo";
import { runSuite, type RunResult, type Target } from "@/runner";
import { summarise } from "@/runner/summary";
import { basics } from "@/suites/builtin";
import type { Suite } from "@/suites/types";
import { Arena } from "./arena";
import { download, runToCsv, runToJson } from "./export";
import { Leaderboard } from "./leaderboard";
import { Setup } from "./setup";

export function Bench() {
  const [suite, setSuite] = useState<Suite>(basics);
  const [targets, setTargets] = useState<Target[]>([]);
  const [result, setResult] = useState<RunResult>({});
  const [running, setRunning] = useState(false);
  const [ranTargets, setRanTargets] = useState<Target[]>([]);
  const [ranSuite, setRanSuite] = useState<Suite | null>(null);
  const abort = useRef<AbortController | null>(null);

  // Start with the scripted demo models so Run works before any key is pasted.
  useEffect(() => {
    demo.listModels(undefined).then((models) =>
      setTargets(models.map((m) => ({ id: `demo/${m.id}`, provider: demo, model: m.id, label: m.label, price: m.price }))),
    );
  }, []);

  const summary = useMemo(
    () => (ranSuite ? summarise(result, ranSuite, ranTargets) : []),
    [result, ranSuite, ranTargets],
  );
  const total = ranSuite ? ranSuite.cases.length * ranTargets.length : 0;
  const finished = summary.reduce((n, s) => n + s.scored + s.errors, 0);

  const run = async () => {
    const ctl = new AbortController();
    abort.current = ctl;
    setRanSuite(suite);
    setRanTargets(targets);
    setResult({});
    setRunning(true);
    try {
      await runSuite({
        suite,
        targets,
        signal: ctl.signal,
        onCell: (cell) =>
          setResult((prev) => ({ ...prev, [cell.targetId]: { ...prev[cell.targetId], [cell.caseId]: cell } })),
      });
    } finally {
      setRunning(false);
    }
  };

  const hasResult = ranSuite !== null && Object.keys(result).length > 0;

  return (
    <main className="grid gap-10">
      <header className="flex items-start justify-between gap-6">
        <div className="grid gap-2">
          <h1 className="text-3xl font-semibold tracking-tighter sm:text-4xl">Evalbench</h1>
          <p className="max-w-2xl text-muted-foreground md:text-lg">
            Run one test set across several language models. See which is better, what it costs, and whether the gap
            is real or just luck.
          </p>
        </div>
        <ModeToggle />
      </header>

      <Setup suite={suite} onSuite={setSuite} targets={targets} onTargets={setTargets} disabled={running} />

      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button type="button" onClick={run} disabled={targets.length === 0}>
            Run {suite.cases.length} cases on {targets.length} {targets.length === 1 ? "model" : "models"}
          </Button>
        )}
        {hasResult && (
          <span className="text-sm tabular-nums text-muted-foreground" data-testid="progress">
            {finished} of {total} done
          </span>
        )}
        {hasResult && !running && ranSuite && (
          <span className="ml-auto flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                download("evalbench-run.json", JSON.stringify(runToJson(ranSuite, ranTargets, result, summary), null, 2), "application/json")
              }
            >
              Download JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => download("evalbench-run.csv", runToCsv(ranSuite, ranTargets, result), "text/csv")}
            >
              Download CSV
            </Button>
          </span>
        )}
      </div>

      {hasResult && ranSuite && (
        <>
          <Leaderboard rows={summary} />
          <Arena suite={ranSuite} targets={ranTargets} result={result} />
        </>
      )}

      <footer className="border-t pt-6 text-sm text-muted-foreground">
        Built by{" "}
        <a className="underline underline-offset-4 hover:text-foreground" href="https://thanush.app">
          Thanush T
        </a>
        . The demo models are scripted stand-ins, not real models: they are there so you can try the page without a key.
      </footer>
    </main>
  );
}
