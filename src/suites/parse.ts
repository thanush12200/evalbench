import type { Case, Check, Suite } from "./types";

export class SuiteError extends Error {}

const CHECK_TYPES = new Set(["exact", "contains", "any_of", "regex", "json"]);

function asCheck(raw: unknown, where: string): Check {
  if (!raw || typeof raw !== "object") throw new SuiteError(`${where}: "check" is missing.`);
  const c = raw as Record<string, unknown>;
  if (typeof c.type !== "string" || !CHECK_TYPES.has(c.type)) {
    throw new SuiteError(`${where}: check type must be one of exact, contains, any_of, regex, json.`);
  }
  if ((c.type === "exact" || c.type === "contains") && typeof c.value !== "string") {
    throw new SuiteError(`${where}: a ${c.type} check needs a text "value".`);
  }
  if (c.type === "any_of" && !(Array.isArray(c.values) && c.values.every((v) => typeof v === "string"))) {
    throw new SuiteError(`${where}: an any_of check needs a list of text "values".`);
  }
  if (c.type === "regex") {
    if (typeof c.pattern !== "string") throw new SuiteError(`${where}: a regex check needs a "pattern".`);
    try {
      new RegExp(c.pattern, typeof c.flags === "string" ? c.flags : "i");
    } catch {
      throw new SuiteError(`${where}: the pattern is not a valid regular expression.`);
    }
  }
  if (c.type === "json" && (c.value === null || typeof c.value !== "object")) {
    throw new SuiteError(`${where}: a json check needs an object or list "value".`);
  }
  return c as unknown as Check;
}

/** Read a test set from JSON text. Throws SuiteError with a message that names the broken case. */
export function parseSuiteJson(text: string): Suite {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SuiteError("This is not valid JSON.");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new SuiteError("The test set must be a JSON object.");
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.cases) || o.cases.length === 0) throw new SuiteError('The test set needs a non-empty "cases" list.');
  const seen = new Set<string>();
  const cases: Case[] = o.cases.map((rc, i) => {
    const where = `Case ${i + 1}`;
    if (!rc || typeof rc !== "object") throw new SuiteError(`${where}: must be an object.`);
    const c = rc as Record<string, unknown>;
    if (typeof c.input !== "string" || !c.input.trim()) throw new SuiteError(`${where}: "input" is missing.`);
    const id = typeof c.id === "string" && c.id ? c.id : `case-${i + 1}`;
    if (seen.has(id)) throw new SuiteError(`${where}: the id "${id}" is used twice.`);
    seen.add(id);
    return {
      kind: "text",
      id,
      input: c.input,
      check: asCheck(c.check, where),
      sample: typeof c.sample === "string" ? c.sample : "",
      note: typeof c.note === "string" ? c.note : undefined,
    };
  });
  return {
    id: typeof o.id === "string" && o.id ? o.id : "custom",
    name: typeof o.name === "string" && o.name ? o.name : "My test set",
    description: typeof o.description === "string" ? o.description : "",
    language: typeof o.language === "string" ? o.language : undefined,
    system: typeof o.system === "string" ? o.system : undefined,
    cases,
  };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * Read a test set from CSV with a header row. Needs an "input" column and an "expected" column.
 * An optional "check" column picks exact (the default), contains or regex.
 */
export function parseSuiteCsv(text: string): Suite {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new SuiteError("The CSV needs a header row and at least one case.");
  const header = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const iInput = header.indexOf("input");
  const iExpected = header.indexOf("expected");
  const iCheck = header.indexOf("check");
  if (iInput < 0 || iExpected < 0) throw new SuiteError('The CSV needs "input" and "expected" columns.');
  const cases: Case[] = lines.slice(1).map((line, i) => {
    const cells = splitCsvLine(line);
    const input = (cells[iInput] ?? "").trim();
    const expected = (cells[iExpected] ?? "").trim();
    if (!input || !expected) throw new SuiteError(`Row ${i + 2}: "input" and "expected" must both be filled.`);
    const kind = (iCheck >= 0 ? cells[iCheck] ?? "" : "").trim().toLowerCase() || "exact";
    const check: Check =
      kind === "contains"
        ? { type: "contains", value: expected }
        : kind === "regex"
          ? { type: "regex", pattern: expected }
          : { type: "exact", value: expected };
    if (!["exact", "contains", "regex"].includes(kind)) {
      throw new SuiteError(`Row ${i + 2}: check must be exact, contains or regex.`);
    }
    return { kind: "text", id: `row-${i + 2}`, input, check: asCheck(check, `Row ${i + 2}`), sample: kind === "regex" ? "" : expected };
  });
  return { id: "custom", name: "My test set", description: "", cases };
}
