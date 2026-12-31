import { expect, test } from "bun:test";
import { trailingEps } from "../src/calc/earnings";
import { mergeRecent, parseFundamentals } from "../src/collector/fundamentals";
import type { Fact } from "../src/types";

const series = (type: string, rows: [string, number][]) => ({ meta: { type: [type] }, [type]: rows.map(([asOfDate, raw]) => ({ asOfDate, reportedValue: { raw } })) });
const answer = {
  timeseries: { result: [
    series("quarterlyNetIncomeCommonStockholders", [["2025-12-31", 100], ["2026-03-31", 200], ["2026-06-30", 300], ["2026-09-30", 400]]),
    series("quarterlyOrdinarySharesNumber", [["2025-12-31", 100], ["2026-03-31", 100], ["2026-06-30", 100], ["2026-09-30", 80]]),
    series("annualNetIncomeCommonStockholders", [["2024-12-31", 900], ["2025-12-31", 1000]]),
    series("annualOrdinarySharesNumber", [["2025-12-31", 100]]),
  ] },
};

test("turns net income and share counts into earnings per share", () => {
  const r = parseFundamentals(answer, "2027-01-01");
  expect(r.shares).toEqual({ filed: "2027-01-01", count: 80 });
  expect(r.recent.map(f => [f.end, f.values[0]![1]])).toEqual([["2025-12-31", 1], ["2026-03-31", 2], ["2026-06-30", 3], ["2026-09-30", 4.4444], ["2025-12-31", 10]]);
  expect(trailingEps(r.recent, []).at(-1)).toMatchObject({ end: "2026-09-30", eps: 10.4444 });
});

test("share counts can be converted to another class (Berkshire B)", () => {
  expect(parseFundamentals(answer, "2027-01-01", 1500).shares!.count).toBe(120_000);
});

test("filings win over Yahoo for the same period, and older Yahoo quarters are kept", () => {
  const f = (start: string, end: string, val: number): Fact => ({ start, end, values: [["2026-01-01", val]], lastFiled: "2026-01-01" });
  const filed = [f("2025-10-01", "2025-12-28", 1.1)];
  const fresh = [f("2025-10-01", "2025-12-31", 1), f("2026-01-01", "2026-03-31", 2)];
  const stored = [f("2025-07-01", "2025-09-30", 0.9), f("2026-01-01", "2026-03-31", 1.9)];
  expect(mergeRecent(filed, stored, fresh).map(x => x.values[0]![1])).toEqual([0.9, 2]);
});

test("an answer without earnings adds nothing", () => {
  expect(parseFundamentals({ timeseries: { result: [] } }, "2027-01-01")).toEqual({ recent: [], shares: null });
});
