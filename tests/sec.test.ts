import { expect, test } from "bun:test";
import { type CompanyFacts, extractEarnings, hasGap, isBehind, isDue } from "../src/collector/sec";

const u = (start: string, end: string, val: number, filed: string, accn = filed) => ({ start, end, val, filed, accn, form: "10-K" });
const facts = (gaap: Record<string, [string, object[]]>, dei: object[] = []) => (({
  facts: {
    "us-gaap": Object.fromEntries(Object.entries(gaap).map(([k, [unit, rows]]) => [k, { units: { [unit]: rows } }])),
    dei: dei.length ? { EntityCommonStockSharesOutstanding: { units: { shares: dei } } } : {},
  },
}) as unknown as CompanyFacts);

test("keeps only the filings where a figure changed, and the last time it was seen", () => {
  const r = extractEarnings([facts({ EarningsPerShareDiluted: ["USD/shares", [
    u("2024-01-01", "2024-12-31", 10, "2025-02-01"), u("2024-01-01", "2024-12-31", 10, "2026-02-01"), u("2024-01-01", "2024-12-31", 5, "2027-02-01"),
  ]] })], "2027-03-01");
  expect(r.eps).toEqual([{ start: "2024-01-01", end: "2024-12-31", values: [["2025-02-01", 10], ["2027-02-01", 5]], lastFiled: "2027-02-01" }]);
});

test("falls back to income over diluted shares, then to basic earnings per share", () => {
  const r = extractEarnings([facts({
    NetIncomeLoss: ["USD", [u("2024-01-01", "2024-12-31", 300, "2025-02-01")]],
    WeightedAverageNumberOfDilutedSharesOutstanding: ["shares", [u("2024-01-01", "2024-12-31", 100, "2025-02-01")]],
    EarningsPerShareBasic: ["USD/shares", [u("2024-01-01", "2024-12-31", 3.1, "2025-02-01"), u("2023-01-01", "2023-12-31", 2.5, "2024-02-01")]],
  })], "2026-01-01");
  expect(r.eps.map(f => f.values[0]![1])).toEqual([2.5, 3]);
});

test("joins the history a company filed under its previous SEC number", () => {
  const old = facts({ EarningsPerShareDiluted: ["USD/shares", [u("2023-01-01", "2023-12-31", 1, "2024-02-01")]] });
  const now = facts({ EarningsPerShareDiluted: ["USD/shares", [u("2024-01-01", "2024-12-31", 2, "2025-02-01")]] });
  expect(extractEarnings([now, old], "2026-01-01").eps.map(f => f.end)).toEqual(["2023-12-31", "2024-12-31"]);
});

test("uses the cover page share count only while it is fresh", () => {
  const w: [string, object[]] = ["shares", [u("2025-01-01", "2025-12-31", 900, "2026-02-01")]];
  const at = (end: string, val: number) => ({ end, val, filed: end, form: "10-Q" });
  expect(extractEarnings([facts({ WeightedAverageNumberOfDilutedSharesOutstanding: w }, [at("2026-01-25", 850)])], "2026-03-01").shares).toEqual({ filed: "2026-01-25", count: 850 });
  expect(extractEarnings([facts({ WeightedAverageNumberOfDilutedSharesOutstanding: w }, [at("2010-01-25", 100)])], "2026-03-01").shares).toEqual({ filed: "2026-02-01", count: 900 });
});

test("earnings are refetched only once the next report could be out, at most daily", () => {
  const file = (end: string, fetched: string) => ({ ticker: "A", ciks: [1], fetched, shares: null, direct: [], read: [], recent: [], eps: [{ start: "2026-07-01", end, values: [["2026-10-30", 1]] as [string, number][], lastFiled: "2026-10-30" }] });
  expect(isDue(null, [1], "2027-01-01")).toBe(true);
  expect(isDue(file("2026-09-30", "2026-11-01"), [1], "2027-01-01")).toBe(false);
  expect(isDue(file("2026-09-30", "2026-11-01"), [1], "2027-01-25")).toBe(true);
  expect(isDue(file("2026-09-30", "2027-01-25"), [1], "2027-01-25")).toBe(false);
  expect(isDue(file("2026-09-30", "2026-11-01"), [1, 2], "2027-01-01")).toBe(true);
});

test("the feed counts as behind when a report is overdue or the share count is old", () => {
  const eps = (end: string) => [{ start: `${Number(end.slice(0, 4)) - 1}${end.slice(4)}`, end, values: [[end, 1]] as [string, number][], lastFiled: end }];
  const shares = { filed: "2026-10-30", count: 1 };
  expect(isBehind({ eps: eps("2026-09-30"), shares }, "2027-01-01")).toBe(false);
  expect(isBehind({ eps: eps("2026-03-31"), shares }, "2027-01-01")).toBe(true);
  expect(isBehind({ eps: [], shares }, "2027-01-01")).toBe(true);
  // A new company with a single quarter: 12 months can't be worked out yet.
  expect(isBehind({ eps: eps("2026-09-30").map(f => ({ ...f, start: "2026-07-01" })), shares }, "2027-01-01")).toBe(true);
  expect(isBehind({ eps: eps("2026-09-30"), shares: { filed: "2015-10-30", count: 1 } }, "2027-01-01")).toBe(true);
});

test("figures from merger documents, which can describe another company, are ignored", () => {
  const other = { ...u("2023-10-01", "2024-09-28", 4.38, "2025-04-29"), form: "8-K" };
  expect(extractEarnings([facts({ EarningsPerShareDiluted: ["USD/shares", [other]] })], "2027-01-01").eps).toEqual([]);
});

test("a missing year in the middle counts as a gap, a late start does not", () => {
  const fy = (y: number) => ({ start: `${y}-01-01`, end: `${y}-12-31`, values: [[`${y + 1}-02-10`, 1]] as [string, number][], lastFiled: `${y + 1}-02-10` });
  const half = (y: number) => ({ start: `${y - 1}-07-01`, end: `${y}-06-30`, values: [[`${y}-08-10`, 1]] as [string, number][], lastFiled: `${y}-08-10` });
  const full = [2020, 2021, 2022, 2023].flatMap(y => [half(y), fy(y)]);
  expect(hasGap(full, "2027-01-01")).toBe(false);
  expect(hasGap(full.filter(f => !f.end.startsWith("2022")), "2027-01-01")).toBe(true);
});
