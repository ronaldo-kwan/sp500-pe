import { expect, test } from "bun:test";
import { epsAt, trailingEps } from "../src/calc/earnings";
import type { Fact } from "../src/types";

const f = (start: string, end: string, filed: string, val: number): Fact => ({ start, end, values: [[filed, val]], lastFiled: filed });
const FY24 = f("2024-01-01", "2024-12-31", "2025-02-10", 10);
const FY25 = f("2025-01-01", "2025-12-31", "2026-02-10", 13);

test("a full year is used as it is", () => {
  expect(trailingEps([FY24], [])).toEqual([{ end: "2024-12-31", known: "2025-02-10", eps: 10 }]);
});

test("mid-year: last year + this year so far - the same stretch last year", () => {
  const rows = [FY24, f("2024-01-01", "2024-06-30", "2024-08-01", 4), f("2025-01-01", "2025-06-30", "2025-08-01", 6),
    f("2025-04-01", "2025-06-30", "2025-08-01", 3.5), FY25];
  expect(trailingEps(rows, []).find(t => t.end === "2025-06-30")).toEqual({ end: "2025-06-30", known: "2025-08-01", eps: 12 });
});

test("52 and 53 week years line up even when dates shift by a few days", () => {
  const rows = [f("2023-10-01", "2024-09-28", "2024-11-01", 6), f("2023-10-01", "2023-12-30", "2024-02-01", 2), f("2024-09-29", "2024-12-28", "2025-01-31", 2.5)];
  expect(trailingEps(rows, []).at(-1)!.eps).toBeCloseTo(6.5);
});

test("four quarters in a row work when there is no yearly figure", () => {
  const q = [f("2024-01-01", "2024-03-31", "2024-05-01", 1), f("2024-04-01", "2024-06-30", "2024-08-01", 2),
    f("2024-07-01", "2024-09-30", "2024-11-01", 3), f("2024-10-01", "2024-12-31", "2025-02-01", 4)];
  expect(trailingEps(q, [])).toEqual([{ end: "2024-12-31", known: "2025-02-01", eps: 10 }]);
});

test("a gap in the quarters gives no figure instead of a wrong one", () => {
  const q = [f("2024-01-01", "2024-03-31", "2024-05-01", 1), f("2024-07-01", "2024-09-30", "2024-11-01", 3), f("2024-10-01", "2024-12-31", "2025-02-01", 4)];
  expect(trailingEps(q, [])).toEqual([]);
});

test("figures no company could earn per share are dropped", () => {
  const rows = [2019, 2020, 2021, 2022, 2023].map(y => f(`${y}-01-01`, `${y}-12-31`, `${y + 1}-02-10`, y === 2021 ? 161_947_002 : 5));
  expect(trailingEps(rows, []).map(t => t.eps)).toEqual([5, 5, 5, 5]);
});

test("old periods first seen as comparisons count as known soon after they ended", () => {
  expect(trailingEps([f("2008-01-01", "2008-12-31", "2011-02-20", 3)], [])[0]!.known).toBe("2009-03-01");
});

test("a month only sees earnings filed by then, and stale ones expire", () => {
  const t = trailingEps([FY24, FY25], []);
  expect(epsAt(t, "2025-01-31")).toBeNull();
  expect(epsAt(t, "2025-02-28")).toBe(10);
  expect(epsAt(t, "2026-01-31")).toBe(10);
  expect(epsAt(t, "2026-02-28")).toBe(13);
  expect(epsAt(t, "2027-12-31")).toBeNull();
});
