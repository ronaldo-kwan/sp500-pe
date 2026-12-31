import { daysBetween } from "../calc/dates";
import type { Books, EarningsFile } from "../types";

interface Series { meta: { type?: string[] }; [type: string]: unknown }
type Point = { asOfDate: string; currencyCode?: string; reportedValue: { raw: number } } | null;

const FLOWS = { income: "NetIncomeCommonStockholders", ebitda: "NormalizedEBITDA", fcf: "FreeCashFlow" };
const STANDS = { debt: "TotalDebt", equity: "CommonStockEquity", cash: "CashCashEquivalentsAndShortTermInvestments", shares: "OrdinarySharesNumber" };
const SLACK = 20;

export const booksUrl = (ticker: string, today: string) => {
  const types = [["annual", { ...FLOWS, ...STANDS }], ["trailing", FLOWS], ["quarterly", STANDS]] as const;
  return `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(ticker.replace(".", "-"))}` +
    `?type=${types.flatMap(([p, names]) => Object.values(names).map(n => p + n)).join(",")}&period1=1500000000&period2=${Date.parse(today) / 1000 + 86400}`;
};

/** Income, cash flow and balance sheet figures. Null when Yahoo has none in dollars. */
export function parseBooks(answer: unknown): Books | null {
  const result = (answer as { timeseries?: { result?: Series[] } }).timeseries?.result ?? [];
  /** One entry per period end, oldest first. */
  function table<K extends string>(period: string, names: Record<K, string>) {
    const out = new Map<string, { end: string } & Record<K, number | null>>();
    const blank = Object.fromEntries(Object.keys(names).map(k => [k, null])) as Record<K, null>;
    for (const [key, name] of Object.entries(names) as [K, string][]) {
      for (const p of (result.find(r => r.meta.type?.[0] === period + name)?.[period + name] ?? []) as Point[]) {
        if (!p || (key !== "shares" && p.currencyCode && p.currencyCode !== "USD")) continue;
        out.set(p.asOfDate, { ...(out.get(p.asOfDate) ?? { end: p.asOfDate, ...blank }), [key]: p.reportedValue.raw });
      }
    }
    return [...out.values()].sort((a, b) => (a.end < b.end ? -1 : 1));
  }
  const years = table("annual", { ...FLOWS, ...STANDS }), trailing = table("trailing", FLOWS).at(-1), quarter = table("quarterly", STANDS).at(-1), year = years.at(-1);
  if (!year && !trailing && !quarter) return null;
  const flows = trailing && (!year || trailing.end >= year.end) ? trailing : year && { end: year.end, income: year.income, ebitda: year.ebitda, fcf: year.fcf };
  const stands = quarter && (!year || quarter.end >= year.end) ? quarter : year && { end: year.end, debt: year.debt, equity: year.equity, cash: year.cash, shares: year.shares };
  return { years, ttm: flows ?? null, sheet: stands ?? null };
}

/** True when these figures were never fetched, or are older than the company's newest earnings. */
export function needsBooks(f: EarningsFile): boolean {
  if (!f.books) return f.books === undefined;
  const last = [f.eps, f.direct, f.recent].map(l => l.at(-1)?.end ?? "").sort().at(-1)!, have = [f.books.ttm?.end ?? "", f.books.sheet?.end ?? ""].sort()[0]!;
  return !!last && (!have || daysBetween(have, last) > SLACK);
}
