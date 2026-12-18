import { describe, expect, it } from "vitest";
import { split } from "@/providers/anthropic";

describe("anthropic message mapping", () => {
  it("lifts system messages out and keeps the rest in order", () => {
    const { system, rest } = split([
      { role: "system", content: "Be brief." },
      { role: "user", content: "hi" },
    ]);
    expect(system).toBe("Be brief.");
    expect(rest).toEqual([{ role: "user", content: "hi" }]);
  });

  it("turns tool calls into tool_use blocks and groups their results into one user message", () => {
    const { rest } = split([
      { role: "user", content: "weather in two cities?" },
      {
        role: "assistant",
        content: "Checking.",
        toolCalls: [
          { id: "a", name: "get_weather", args: { city: "Hospet" } },
          { id: "b", name: "get_weather", args: { city: "Mysuru" } },
        ],
      },
      { role: "tool", content: "31 C", toolCallId: "a" },
      { role: "tool", content: "27 C", toolCallId: "b" },
    ]);
    expect(rest[1]).toEqual({
      role: "assistant",
      content: [
        { type: "text", text: "Checking." },
        { type: "tool_use", id: "a", name: "get_weather", input: { city: "Hospet" } },
        { type: "tool_use", id: "b", name: "get_weather", input: { city: "Mysuru" } },
      ],
    });
    // Both results must go back together, or the model learns to stop calling tools in parallel.
    expect(rest).toHaveLength(3);
    expect(rest[2]).toEqual({
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "a", content: "31 C" },
        { type: "tool_result", tool_use_id: "b", content: "27 C" },
      ],
    });
  });

  it("has no system when none was given", () => {
    expect(split([{ role: "user", content: "hi" }]).system).toBeUndefined();
  });
});
