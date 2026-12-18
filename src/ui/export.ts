import type { RunResult, Target } from "@/runner";
import type { TargetSummary } from "@/runner/summary";
import type { Suite } from "@/suites/types";

/** A finished run as plain data. Keys are never part of it. */
export function runToJson(suite: Suite, targets: Target[], result: RunResult, summary: TargetSummary[]) {
  return {
    format: "evalbench-run/1",
    savedAt: new Date().toISOString(),
    suite,
    models: targets.map((t) => ({ id: t.id, provider: t.provider.id, model: t.model, label: t.label, price: t.price })),
    summary: summary.map(({ byCase: _byCase, ...rest }) => rest),
    cells: targets.flatMap((t) => suite.cases.map((c) => result[t.id]?.[c.id]).filter(Boolean)),
  };
}

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function runToCsv(suite: Suite, targets: Target[], result: RunResult): string {
  const rows = [["case", "input", "model", "status", "pass", "reason", "answer", "first_word_ms", "total_ms", "input_tokens", "output_tokens", "cost_usd"]];
  for (const c of suite.cases) {
    for (const t of targets) {
      const cell = result[t.id]?.[c.id];
      if (!cell) continue;
      rows.push([
        c.id,
        c.input,
        t.label,
        cell.status,
        cell.score ? String(cell.score.pass) : "",
        cell.score?.detail ?? cell.error ?? "",
        cell.output,
        cell.firstTokenMs === undefined ? "" : String(Math.round(cell.firstTokenMs)),
        cell.totalMs === undefined ? "" : String(Math.round(cell.totalMs)),
        cell.usage ? String(cell.usage.inputTokens) : "",
        cell.usage ? String(cell.usage.outputTokens) : "",
        cell.cost === undefined ? "" : String(cell.cost),
      ]);
    }
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
