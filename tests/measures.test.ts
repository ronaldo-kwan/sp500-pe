import { expect, test } from "bun:test";
import { measure, type MeasureInput } from "../src/calc/measures";
import { judge, summary } from "../src/calc/verdict";
import { booksUrl, needsBooks, parseBooks } from "../src/collector/books";
import type { Books, EarningsFile, Measures, Row } from "../src/types";

const year = (y: number, over = {}) => ({ end: `${y}-12-31`, income: 100, ebitda: 200, fcf: 80, debt: 300, equity: 500, cash: 100, shares: 10, ...over });
const books: Books = { years: [2022, 2023, 2024, 2025].map(y => year(y)), ttm: { end: "2026-09-30", income: 150, ebitda: 250, fcf: 120 }, sheet: { end: "2026-09-30", debt: 400, equity: 600, cash: 200, shares: 10 } };
const months = Array.from({ length: 72 }, (_, i) => ({ date: new Date(Date.UTC(2021, i + 1, 0)).toISOString().slice(0, 10), close: 100 }));
const ttm = (end: string, eps: number) => ({ end, known: end, eps });
const input = (over: Partial<MeasureInput> = {}): MeasureInput => ({
  industry: "Semiconductors", books, cap: 2000, price: 200, date: "2026-12-30", months, eps: 15,
  earnings: [ttm("2021-09-30", 7.5), ...[2022, 2023, 2024].map(y => ttm(`${y}-12-31`, 10)), ttm("2025-09-30", 12), ttm("2025-12-31", 10), ttm("2026-09-30", 15)], ...over,
});

test("works out each measure from the last 12 months and the newest balance sheet", () => {
  const m = measure(input());
  expect(m.ev.now).toBeCloseTo((2000 + 400 - 200) / 250, 1);
  expect(m.fcf.now).toBeCloseTo(6);
  expect(m.growth.now).toBeCloseTo(25);
  expect(m.roe.now).toBeCloseTo(25); // 15 a share on 10 shares, over 600
  expect(m.debt.now).toBeCloseTo(0.67);
});

test("compares with the company's own last fiscal years, at the prices of the time", () => {
  const m = measure(input());
  expect(m.ev.own).toBeCloseTo((1000 + 300 - 100) / 200, 1); // the price was half of today's
  expect(m.fcf.own).toBeCloseTo(8);
  expect(m.growth.own).toBeCloseTo(14.87, 1);
  expect(m.roe.own).toBeCloseTo(20);
  expect(measure(input({ books: { ...books, ttm: { ...books.ttm!, income: -999 } } })).roe.now).toBeCloseTo(25); // the filed earnings count
  expect(m.debt.own).toBeCloseTo(0.6);
  expect(measure(input({ books: { ...books, years: books.years.slice(2) } })).roe.own).toBeNull();
});

test("says why a measure is missing", () => {
  const poor: Books = { ...books, sheet: { ...books.sheet!, equity: -50 }, ttm: { ...books.ttm!, income: -20, ebitda: -5 } };
  const m = measure(input({ books: poor }));
  expect([m.roe.why, m.debt.why, m.ev.why]).toEqual(["equity", "equity", "loss"]);
  expect(measure(input({ industry: "Diversified Banks" })).fcf).toEqual({ now: null, own: null, why: "lender" });
  expect(measure(input({ industry: "Insurance Brokers" })).fcf.now).toBeCloseTo(6);
  expect(measure(input({ earnings: [ttm("2025-09-30", -2), ttm("2026-09-30", 15)] })).growth.why).toBe("before");
  expect(measure(input({ eps: -1 })).growth).toMatchObject({ now: null, why: "loss" });
  expect(measure(input({ books: null })).roe).toEqual({ now: null, own: null });
});

test("an EBITDA below the net profit is a mistake, not a figure", () => {
  const wrong = { ...books, ttm: { ...books.ttm!, ebitda: 27 }, years: books.years.map(y => ({ ...y, ebitda: 5 })) };
  expect(measure(input({ books: wrong })).ev).toEqual({ now: null, own: null });
});

test("figures that are more than 15 months old are not shown", () => {
  expect(measure(input({ date: "2028-06-30" })).roe.now).toBeNull();
});

const none = { now: null, own: null };
const row = (i: number, over: Partial<Row> = {}, m: Partial<Measures> = {}): Row => ({
  ticker: `T${i}`, name: "", sector: "Energy", industry: "", cik: i, price: 1, date: "2026-12-30", pe: 10 + i, eps: 1, cap: 1, sma: 0, windows: [{ avg: 20, dev: 1 }, null, null],
  measures: { ev: none, fcf: { now: i, own: null }, growth: none, roe: none, debt: { now: i / 10, own: null }, ...m }, ...over,
});
const rows = Array.from({ length: 12 }, (_, i) => row(i));
const of = (r: Row, key: string, all = rows) => judge(r, all).find(v => v.key === key)!;

test("the best third of the sector is good, the worst third is bad", () => {
  const labels = (key: string) => rows.map(r => of(r, key).label?.[0]).join("");
  expect(labels("pe")).toBe("GGGGAAAABBBB");
  expect(labels("debt")).toBe("GGGGAAAABBBB");
  expect(labels("fcf")).toBe("BBBBAAAAGGGG");
  expect(of(rows[0]!, "pe")).toMatchObject({ sector: 15.5, own: 20 });
});

test("a loss or a shrinking figure is bad, whatever the sector does", () => {
  const all = rows.map((r, i) => row(i, {}, { roe: { now: -20 + i, own: null } }));
  expect(of(all[11]!, "roe", all).label).toBe("Bad");
  expect(of(row(3, { pe: null, eps: -2 }), "pe")).toMatchObject({ now: null, why: "loss", label: "Bad" });
});

test("a high return is not good when there is hardly any equity behind it", () => {
  const all = rows.map((r, i) => row(i, {}, { roe: { now: 10 + i, own: null }, debt: { now: i === 11 ? 26 : 1, own: null } }));
  expect(of(all[11]!, "roe", all).label).toBe("Average");
  expect(of(all[10]!, "roe", all).label).toBe("Good");
});

test("no label without a figure, or with too few companies to compare", () => {
  expect(of(rows[0]!, "ev").label).toBeNull();
  expect(of(rows[0]!, "pe", rows.slice(0, 5)).label).toBeNull();
});

test("two share classes of one company count once", () => {
  expect(of(rows[0]!, "pe", [...rows, ...Array.from({ length: 9 }, () => row(11))]).sector).toBe(15.5);
});

test("sums the labels up", () => {
  expect(summary(judge(rows[0]!, rows))).toBe("2 good, 0 average, 1 bad");
});

const series = (type: string, points: [string, number][], currencyCode = "USD") => ({ meta: { type: [type] }, [type]: [null, ...points.map(([asOfDate, raw]) => ({ asOfDate, currencyCode, reportedValue: { raw } }))] });
const answer = (...result: unknown[]) => ({ timeseries: { result } });

test("reads Yahoo's yearly, 12 month and balance sheet figures", () => {
  const b = parseBooks(answer(
    series("annualNetIncomeCommonStockholders", [["2024-12-31", 5], ["2025-12-31", 6]]), series("annualCommonStockEquity", [["2025-12-31", 60]]),
    series("trailingNetIncomeCommonStockholders", [["2025-06-30", 4], ["2026-09-30", 7]]), series("trailingFreeCashFlow", [["2026-09-30", 3]]),
    series("quarterlyCommonStockEquity", [["2026-06-30", 70], ["2026-09-30", 71]]), series("quarterlyTotalDebt", [["2026-09-30", 9]]),
  ))!;
  expect(b.years.map(y => [y.end, y.income, y.equity])).toEqual([["2024-12-31", 5, null], ["2025-12-31", 6, 60]]);
  expect(b.ttm).toEqual({ end: "2026-09-30", income: 7, ebitda: null, fcf: 3 });
  expect(b.sheet).toEqual({ end: "2026-09-30", debt: 9, equity: 71, cash: null, shares: null });
});

test("the last full year stands in when it is the newest, figures in other currencies are left out", () => {
  const annual = series("annualNetIncomeCommonStockholders", [["2026-10-31", 8]]);
  expect(parseBooks(answer(annual, series("trailingNetIncomeCommonStockholders", [["2026-07-31", 7]])))!.ttm).toMatchObject({ end: "2026-10-31", income: 8 });
  expect(parseBooks(answer(series("annualNetIncomeCommonStockholders", [["2025-12-31", 8]], "EUR")))).toBeNull();
  const moved = series("annualNetIncomeCommonStockholders", [["2025-12-31", 8]]);
  (moved.annualNetIncomeCommonStockholders as unknown[]).unshift({ asOfDate: "2022-12-31", currencyCode: "EUR", reportedValue: { raw: 3 } });
  expect(parseBooks(answer(moved))!.years.map(y => y.income)).toEqual([8]);
  expect(parseBooks(answer())).toBeNull();
  expect(booksUrl("BRK.B", "2027-01-01")).toContain("/BRK-B?type=");
});

test("figures are fetched again until they match the newest report", () => {
  const file = (books: Books | null | undefined, end: string) => ({ eps: [{ start: "2026-07-01", end, values: [["2026-10-30", 1]], lastFiled: "2026-10-30" }], direct: [], recent: [], books }) as unknown as EarningsFile;
  expect(needsBooks(file(undefined, "2026-09-30"))).toBe(true);
  expect(needsBooks(file(books, "2026-09-26"))).toBe(false);
  expect(needsBooks(file(books, "2026-12-31"))).toBe(true);
  expect(needsBooks(file(null, "2026-12-31"))).toBe(false);
});
