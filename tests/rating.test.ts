import { expect, test } from "bun:test";
import { compress, deviation, monthlyPe, rate, windowStat } from "../src/calc/rating";
import type { MonthPe } from "../src/calc/rating";

const monthly = (n: number, pe: (i: number) => number | null, last = "2026-12-31"): MonthPe[] =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)) - (n - 1 - i), 0));
    return { date: d.toISOString().slice(0, 10), pe: pe(i) };
  });

test("extreme P/Es are compressed, normal ones are not", () => {
  expect(compress(20)).toBe(20);
  expect(compress(70)).toBe(70);
  expect(compress(1)).toBe(1);
  expect(compress(425.87)).toBeCloseTo(70 * (1 + Math.log(425.87 / 70)));
  expect(compress(0.5)).toBeGreaterThan(0.5);
  expect(compress(0.5)).toBeLessThan(1);
});

test("the top and bottom 10% of months are left out", () => {
  const s = windowStat(monthly(60, i => (i < 6 ? 1 : i < 12 ? 69 : i % 2 ? 21 : 19)), 5, "2026-12-31")!;
  expect(s.avg).toBeCloseTo(20);
  expect(s.dev).toBeCloseTo(1);
});

test("a window without data back to its start has no rating", () => {
  expect(windowStat(monthly(50, () => 20), 5, "2026-12-31")).toBeNull();
  expect(windowStat(monthly(61, i => 20 + (i % 3)), 5, "2026-12-31")).not.toBeNull();
  expect(windowStat(monthly(61, i => 20 + (i % 3)), 10, "2026-12-31")).toBeNull();
});

test("a window with too many loss-making months has no rating", () => {
  expect(windowStat(monthly(61, i => (i < 30 ? null : 20 + (i % 3))), 5, "2026-12-31")).toBeNull();
  expect(windowStat(monthly(61, i => (i < 15 ? null : 20 + (i % 3))), 5, "2026-12-31")).not.toBeNull();
});

test("ratings follow the 1 and 2 standard deviation lines", () => {
  const at = (z: number) => rate(20 + z * 2, { avg: 20, dev: 2 });
  expect([-2.1, -1.5, -0.9, 0, 0.9, 1.5, 2.1].map(at)).toEqual(["Low", "Under", "Fair", "Fair", "Fair", "Over", "High"]);
  expect(rate(null, { avg: 20, dev: 2 })).toBeNull();
  expect(rate(20, null)).toBeNull();
  expect(deviation(24, { avg: 20, dev: 0 })).toBeNull();
});

test("loss-making months are null, never a negative P/E", () => {
  const t = [{ end: "2024-12-31", known: "2025-02-10", eps: -2 }, { end: "2025-12-31", known: "2026-02-10", eps: 5 }];
  expect(monthlyPe([{ date: "2024-12-31", close: 90 }, { date: "2025-06-30", close: 100 }, { date: "2026-06-30", close: 100 }], t))
    .toEqual([{ date: "2025-06-30", pe: null }, { date: "2026-06-30", pe: 20 }]);
});

test("a window with a long gap in the earnings has no rating", () => {
  const gap = monthly(61, i => 20 + (i % 3)).filter((_, i) => i < 20 || i > 32);
  expect(windowStat(gap, 5, "2026-12-31")).toBeNull();
});
