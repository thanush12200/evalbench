/** Wilson score interval for a pass rate. Returns [low, high] as fractions. */
export function wilson(passes: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = passes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

function logChoose(n: number, k: number): number {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/**
 * Exact McNemar test for two models run on the same cases.
 * b = cases only the first passed, c = cases only the second passed.
 * Returns the two-sided p-value. Cases both passed or both failed carry no information.
 */
export function mcnemarExact(b: number, c: number): number {
  const n = b + c;
  if (n === 0) return 1;
  const k = Math.min(b, c);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logChoose(n, i) - n * Math.LN2);
  return Math.min(1, 2 * tail);
}

export interface Comparison {
  onlyA: number;
  onlyB: number;
  p: number;
  /** "a", "b", or "none" when the gap could be chance at the 5% level. */
  winner: "a" | "b" | "none";
}

/** Compare two models case by case. `a` and `b` map case id to pass or fail; only shared ids count. */
export function compare(a: Record<string, boolean>, b: Record<string, boolean>): Comparison {
  let onlyA = 0;
  let onlyB = 0;
  for (const id of Object.keys(a)) {
    if (!(id in b)) continue;
    if (a[id] && !b[id]) onlyA++;
    if (!a[id] && b[id]) onlyB++;
  }
  const p = mcnemarExact(onlyA, onlyB);
  const winner = p < 0.05 ? (onlyA > onlyB ? "a" : "b") : "none";
  return { onlyA, onlyB, p, winner };
}

/** Median of a list, or undefined when it is empty. */
export function median(xs: number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Holm's step-down correction for several comparisons made at once.
 * Returns adjusted p-values in the order they were given.
 */
export function holm(ps: number[]): number[] {
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const out = new Array<number>(ps.length);
  let running = 0;
  order.forEach(({ p, i }, rank) => {
    running = Math.max(running, Math.min(1, p * (ps.length - rank)));
    out[i] = running;
  });
  return out;
}
