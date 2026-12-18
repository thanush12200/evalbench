import { describe, expect, it } from "vitest";
import { compare, mcnemarExact, median, wilson } from "@/stats";

describe("wilson", () => {
  it("matches the worked value for 8 of 10", () => {
    const [lo, hi] = wilson(8, 10);
    expect(lo).toBeCloseTo(0.4902, 3);
    expect(hi).toBeCloseTo(0.9433, 3);
  });
  it("stays inside 0 and 1 at the edges", () => {
    expect(wilson(0, 10)[0]).toBe(0);
    expect(wilson(10, 10)[1]).toBe(1);
    expect(wilson(10, 10)[0]).toBeCloseTo(0.7225, 3);
  });
  it("says nothing when there are no cases", () => {
    expect(wilson(0, 0)).toEqual([0, 1]);
  });
});

describe("mcnemarExact", () => {
  it("is 2 * (1/32) for five wins to none", () => {
    expect(mcnemarExact(5, 0)).toBeCloseTo(0.0625, 6);
  });
  it("is 20/512 for eight wins to one", () => {
    expect(mcnemarExact(8, 1)).toBeCloseTo(0.0390625, 6);
  });
  it("is 1 when the models never disagree or split evenly", () => {
    expect(mcnemarExact(0, 0)).toBe(1);
    expect(mcnemarExact(3, 3)).toBe(1);
  });
  it("does not care which side is which", () => {
    expect(mcnemarExact(2, 9)).toBe(mcnemarExact(9, 2));
  });
});

describe("compare", () => {
  const all = (ids: string[], pass: boolean) => Object.fromEntries(ids.map((i) => [i, pass]));
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i"];
  it("names no winner when the gap is small", () => {
    const r = compare({ ...all(ids, true) }, { ...all(ids, true), a: false, b: false });
    expect(r.onlyA).toBe(2);
    expect(r.winner).toBe("none");
  });
  it("names a winner when one model wins eight cases to one", () => {
    const a = { ...all(ids, true), i: false };
    const b = { ...all(ids, false), i: true };
    const r = compare(a, b);
    expect(r).toMatchObject({ onlyA: 8, onlyB: 1, winner: "a" });
  });
  it("ignores cases only one model ran", () => {
    expect(compare({ x: true, y: true }, { x: false }).onlyA).toBe(1);
  });
});

describe("median", () => {
  it("handles odd, even and empty lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeUndefined();
  });
});
