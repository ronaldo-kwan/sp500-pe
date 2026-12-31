import { expect, test } from "bun:test";
import { capText, defaults, fromQuery, renderRows, select, toQuery } from "../site/src/view";
import type { Latest, Row } from "../src/types";

const row = (ticker: string, over: Partial<Row> = {}): Row => ({
  ticker, name: `${ticker} Inc`, sector: "Energy", industry: "Oil", cik: 1, price: 100, date: "2026-12-30", pe: 20, eps: 5, cap: 1e9, sma: 1,
  windows: [{ avg: 20, dev: 2 }, { avg: 10, dev: 2 }, null], ...over,
});
const data = (rows: Row[]): Latest => ({ updated: "2026-12-30", sectors: { Energy: 18, Utilities: null }, rows });
const tickers = (d: Latest, s = {}) => select(d, { ...defaults, ...s }).map(r => r.ticker);

test("biggest companies come first by default", () => {
  expect(tickers(data([row("A", { cap: 1 }), row("B", { cap: 3 }), row("C", { cap: null }), row("D", { cap: 2 })]))).toEqual(["B", "D", "A", "C"]);
});

test("missing values stay last in both directions", () => {
  const d = data([row("A", { pe: null }), row("B", { pe: 9 }), row("C", { pe: 30 })]);
  expect(tickers(d, { sort: "pe", dir: "asc" })).toEqual(["B", "C", "A"]);
  expect(tickers(d, { sort: "pe", dir: "desc" })).toEqual(["C", "B", "A"]);
});

test("window columns sort by what the tab shows", () => {
  const d = data([row("A", { windows: [{ avg: 30, dev: 10 }, null, null] }), row("B", { windows: [{ avg: 15, dev: 1 }, null, null] })]);
  expect(tickers(d, { sort: "w0", dir: "asc", tab: "average" })).toEqual(["B", "A"]);
  expect(tickers(d, { sort: "w0", dir: "asc", tab: "deviation" })).toEqual(["A", "B"]);
});

test("search matches the ticker or the name, sector and rating filters combine", () => {
  const d = data([row("AAPL", { name: "Apple Inc." }), row("GAP", { name: "Gap", sector: "Utilities" }), row("X", { pe: 25 })]);
  expect(tickers(d, { q: "apple" })).toEqual(["AAPL"]);
  expect(tickers(d, { q: " ap " })).toEqual(["AAPL", "GAP"]);
  expect(tickers(d, { sector: "Utilities" })).toEqual(["GAP"]);
  expect(tickers(d, { rating: "High", years: 0 })).toEqual(["X"]);
  expect(tickers(d, { rating: "High", years: 1, sector: "Utilities" })).toEqual(["GAP"]);
});

test("the view survives a round trip through the link, and junk is ignored", () => {
  const s = { ...defaults, tab: "average" as const, q: "a&b", sector: "Energy", rating: "Low" as const, years: 2 as const, sort: "pe" as const, dir: "asc" as const, stock: "BRK.B" };
  expect(fromQuery(toQuery(s))).toEqual(s);
  expect(toQuery(defaults)).toBe("");
  expect(fromQuery("?tab=x&sort=__proto__&dir=up&rating=Bad&years=99")).toEqual(defaults);
});

test("rows show ratings, spreads and dashes for what is missing", () => {
  const html = renderRows(data([row("A"), row("B", { pe: null, eps: -1, cap: null, sma: null })]), defaults);
  const [a, b] = html.split("</tr>");
  expect(a).toContain("+2.00");
  expect(a).toContain(">Fair<");
  expect(a).toContain(">High<");
  expect(a).toContain("30 Dec");
  expect(b).toContain("Lost money");
  expect(b).not.toContain("null");
  expect(b).not.toContain("NaN");
});

test("names are escaped", () => {
  expect(renderRows(data([row("T", { name: `AT&T <b>"x"` })]), defaults)).toContain("AT&amp;T &lt;b&gt;&quot;x&quot;");
});

test("market caps are short", () => {
  expect([4.94e12, 972.9e9, 5.2e9].map(capText)).toEqual(["4.94T", "972.90B", "5.20B"]);
});

test("the top filter keeps the largest companies of the whole index, then the other filters apply", () => {
  const d = data(Array.from({ length: 60 }, (_, i) => row(`T${i}`, { cap: 1000 - i, pe: i, sector: i === 0 || i === 30 ? "Utilities" : "Energy" })));
  expect(tickers(d, { top: 20 })).toHaveLength(20);
  expect(tickers(d, { top: 20, sort: "pe", dir: "desc" })[0]).toBe("T19");
  expect(tickers(d, { top: 20, sector: "Utilities" })).toEqual(["T0"]);
  expect(tickers(d, { top: 200 })).toHaveLength(60);
  expect(fromQuery("?top=50").top).toBe(50);
  expect(fromQuery("?top=7").top).toBe(0);
});

test("a company's name opens its history", () => {
  expect(renderRows(data([row("BRK.B")]), defaults)).toContain(`href="?stock=BRK.B"`);
});
