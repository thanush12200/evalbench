import type { ToolDef } from "@/core/types";

/** How a text answer is checked. */
export type Check =
  | { type: "exact"; value: string; ignoreCase?: boolean }
  /** Whole words by default, so "43" is not found inside "143". Set partial to match inside words. */
  | { type: "contains"; value: string; ignoreCase?: boolean; partial?: boolean }
  | { type: "any_of"; values: string[]; ignoreCase?: boolean; partial?: boolean }
  | { type: "regex"; pattern: string; flags?: string }
  /** The answer must be JSON, and every key given here must match. */
  | { type: "json"; value: Record<string, unknown> | unknown[] };

export interface TextCase {
  kind: "text";
  id: string;
  input: string;
  check: Check;
  /** One answer that passes the check. Used by the scripted demo models and to test the case itself. */
  sample: string;
  note?: string;
}

export type Case = TextCase;

export interface Suite {
  id: string;
  name: string;
  description: string;
  language?: string;
  system?: string;
  tools?: ToolDef[];
  cases: Case[];
}
