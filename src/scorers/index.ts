import type { Check } from "@/suites/types";

export interface Score {
  pass: boolean;
  /** Short reason a person can read in the drill-down. */
  detail: string;
}

/** Trim, collapse whitespace, and drop one layer of wrapping quotes or a final full stop. */
export function normalise(s: string): string {
  let t = s.normalize("NFC").trim().replace(/\s+/g, " ");
  t = t.replace(/^["'“‘`]+|["'”’`]+$/g, "").trim();
  t = t.replace(/[.。।]$/, "").trim();
  return t;
}

function fold(s: string, ignoreCase: boolean | undefined): string {
  return ignoreCase === false ? s : s.toLocaleLowerCase();
}

/** Pull the first JSON object or array out of an answer that may wrap it in prose or a code fence. */
export function extractJson(answer: string): unknown {
  const fenced = answer.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenced?.[1], answer];
  for (const c of candidates) {
    if (!c) continue;
    const start = c.search(/[[{]/);
    if (start < 0) continue;
    const open = c[start];
    const close = open === "{" ? "}" : "]";
    const end = c.lastIndexOf(close);
    if (end <= start) continue;
    try {
      return JSON.parse(c.slice(start, end + 1));
    } catch {
      // try the next candidate
    }
  }
  return undefined;
}

/** True when every key in `want` is present in `got` with an equal value. Extra keys in `got` are fine. */
export function matchesPartial(got: unknown, want: unknown): boolean {
  if (want === null || typeof want !== "object") {
    if (typeof want === "string" && typeof got === "string") {
      return normalise(got).toLocaleLowerCase() === normalise(want).toLocaleLowerCase();
    }
    return got === want;
  }
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) return false;
    return want.every((w, i) => matchesPartial(got[i], w));
  }
  if (got === null || typeof got !== "object" || Array.isArray(got)) return false;
  const g = got as Record<string, unknown>;
  return Object.entries(want as Record<string, unknown>).every(([k, v]) => matchesPartial(g[k], v));
}

export function scoreText(answer: string, check: Check): Score {
  switch (check.type) {
    case "exact": {
      const pass = fold(normalise(answer), check.ignoreCase) === fold(normalise(check.value), check.ignoreCase);
      return { pass, detail: pass ? "Matches the expected answer" : `Expected "${check.value}"` };
    }
    case "contains": {
      const pass = fold(answer.normalize("NFC"), check.ignoreCase).includes(
        fold(check.value.normalize("NFC"), check.ignoreCase),
      );
      return { pass, detail: pass ? `Contains "${check.value}"` : `Does not contain "${check.value}"` };
    }
    case "any_of": {
      const a = fold(answer.normalize("NFC"), check.ignoreCase);
      const hit = check.values.find((v) => a.includes(fold(v.normalize("NFC"), check.ignoreCase)));
      return hit
        ? { pass: true, detail: `Contains "${hit}"` }
        : { pass: false, detail: `Contains none of: ${check.values.join(", ")}` };
    }
    case "regex": {
      let re: RegExp;
      try {
        re = new RegExp(check.pattern, check.flags ?? "i");
      } catch {
        return { pass: false, detail: `The test's pattern is not valid: ${check.pattern}` };
      }
      const pass = re.test(answer);
      return { pass, detail: pass ? `Matches /${check.pattern}/` : `Does not match /${check.pattern}/` };
    }
    case "json": {
      const got = extractJson(answer);
      if (got === undefined) return { pass: false, detail: "The answer has no JSON in it" };
      const pass = matchesPartial(got, check.value);
      return { pass, detail: pass ? "JSON has the expected values" : "JSON is missing an expected value" };
    }
  }
}
