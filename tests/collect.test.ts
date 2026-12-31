import { expect, test } from "bun:test";
import { collect, type Sources } from "../src/collector/run";
import { parseCompanies } from "../src/collector/companies";
import type { EarningsFile, Histories, Latest, Prices } from "../src/types";

const months = Array.from({ length: 190 }, (_, i) => ({ date: new Date(Date.UTC(2011, i + 1, 0)).toISOString().slice(0, 10), close: 100 + (i % 5) })).filter(m => m.date < "2026-12-01");
const eps = Array.from({ length: 17 }, (_, i) => 2009 + i).map(y => ({ start: `${y}-01-01`, end: `${y}-12-31`, values: [[`${y + 1}-02-10`, 5]] as [string, number][], lastFiled: `${y + 1}-02-10` }));
const prices = (price: number): Prices => ({ price, date: "2026-12-30", sma200: 100, months, splits: [] });
const companies = Array.from({ length: 20 }, (_, i) => ({ ticker: `T${i}`, name: `Co ${i}`, sector: "Energy", industry: "Oil", cik: i }));

function setup(over: Partial<Sources> = {}, previous: Latest | null = null, oldHistory: Histories = {}) {
  const files = new Map<string, EarningsFile>();
  let saved: Latest | null = null;
  let history: Histories = {};
  const sources: Sources = {
    companies: async () => companies,
    earnings: async c => ({ ticker: c.ticker, ciks: [c.cik], fetched: "2027-01-01", eps, direct: [], read: [], recent: [], shares: { filed: "2026-10-30", count: 10 } }),
    prices: async () => prices(110),
    ...over,
  };
  const store = { readEarnings: (t: string) => files.get(t) ?? null, writeEarnings: (f: EarningsFile) => void files.set(f.ticker, f), readLatest: () => previous, writeLatest: (l: Latest) => void (saved = l), readHistory: () => oldHistory, writeHistory: (h: Histories) => void (history = h) };
  return { files, run: () => collect(sources, store, "2027-01-01", () => {}), saved: () => saved, history: () => history };
}

test("a full run saves a row for every company with all three windows", async () => {
  const s = setup();
  expect(await s.run()).toEqual({ rows: 20, failed: [] });
  const row = s.saved()!.rows[0]!;
  expect(row).toMatchObject({ ticker: "T0", price: 110, pe: 22, cap: 1100, sma: 10, date: "2026-12-30" });
  expect(row.windows.every(w => w !== null && Math.abs(w.avg - 20.4) < 0.1)).toBe(true);
  expect(s.saved()!.sectors.Energy).toBeCloseTo(22);
  expect(Object.keys(s.history())).toHaveLength(20);
  expect(s.history().T0!.pe.at(-1)).toBeCloseTo(months.at(-1)!.close / 5);
});

test("one failing company keeps its last good row and date", async () => {
  const first = setup();
  await first.run();
  const old = { ...first.saved()!, rows: first.saved()!.rows.map(r => ({ ...r, date: "2026-12-29" })) };
  const s = setup({ prices: async c => { if (c.ticker === "T3") throw new Error("blocked"); return prices(120); } }, old, { T3: { from: "2026-11", pe: [7] } });
  expect((await s.run()).failed).toEqual(["T3: blocked"]);
  expect(s.saved()!.rows.find(r => r.ticker === "T3")).toMatchObject({ price: 110, date: "2026-12-29" });
  expect(s.saved()!.rows).toHaveLength(20);
  expect(s.history().T3).toEqual({ from: "2026-11", pe: [7] });
});

test("when many companies fail, nothing is saved", async () => {
  const s = setup({ prices: async c => { if (c.cik < 3) throw new Error("blocked"); return prices(120); } });
  expect(s.run()).rejects.toThrow("3 of 20");
  await Bun.sleep(5);
  expect(s.saved()).toBeNull();
});

test("a failed earnings refresh falls back to the stored earnings", async () => {
  const s = setup({ earnings: async () => { throw new Error("down"); } });
  for (const c of companies) s.files.set(c.ticker, { ticker: c.ticker, ciks: [c.cik], fetched: "2026-01-01", eps, direct: [], read: [], recent: [], shares: { filed: "2025-10-30", count: 10 } });
  expect((await s.run()).failed).toEqual([]);
  expect(s.saved()!.rows[0]!.pe).toBe(22);
});

test("a loss-making company has no P/E but still shows its price and size", async () => {
  const loss = eps.map(f => ({ ...f, values: [[f.values[0]![0], -1]] as [string, number][] }));
  const s = setup({ earnings: async c => ({ ticker: c.ticker, ciks: [c.cik], fetched: "2027-01-01", eps: loss, direct: [], read: [], recent: [], shares: { filed: "2026-10-30", count: 10 } }) });
  await s.run();
  expect(s.saved()!.rows[0]).toMatchObject({ pe: null, eps: -1, cap: 1100, windows: [null, null, null] });
});

test("the company list handles quoted commas and refuses a broken download", () => {
  const head = "Symbol,Security,GICS Sector,GICS Sub-Industry,Headquarters Location,Date added,CIK,Founded,Exchange\n";
  const line = (i: number) => `T${i},"Co, Inc. ${i}",Energy,Oil,"Austin, Texas",1957-03-04,${i + 1},1902,NYSE`;
  const good = head + Array.from({ length: 503 }, (_, i) => line(i)).join("\n");
  expect(parseCompanies(good)[0]).toEqual({ ticker: "T0", name: "Co, Inc. 0", sector: "Energy", industry: "Oil", cik: 1 });
  expect(() => parseCompanies(head + line(1))).toThrow("1 companies");
  expect(() => parseCompanies("<html>nope</html>")).toThrow();
});
