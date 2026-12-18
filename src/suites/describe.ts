import type { Case, Check, ExpectedCall } from "./types";

export function describeCheck(check: Check): string {
  switch (check.type) {
    case "exact":
      return check.value;
    case "contains":
      return `contains "${check.value}"`;
    case "any_of":
      return check.values.join(" or ");
    case "regex":
      return `matches /${check.pattern}/`;
    case "json":
      return JSON.stringify(check.value);
  }
}

export function describeCall(call: ExpectedCall): string {
  const args = Object.entries(call.args ?? {})
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join(", ");
  return `${call.name}(${args})`;
}

/** What a case expects, in one line a person can read. */
export function describeExpectation(c: Case): string {
  if (c.kind === "text") return describeCheck(c.check);
  const calls = c.expect.calls.length ? c.expect.calls.map(describeCall).join(c.expect.order === "strict" ? ", then " : " and ") : "no tool call";
  if (c.expect.final) {
    const check = describeCheck(c.expect.final);
    const phrase = c.expect.final.type === "exact" ? `is "${check}"` : check;
    return c.expect.calls.length ? `${calls}, then an answer that ${phrase}` : `no tool call, and an answer that ${phrase}`;
  }
  return calls;
}
