import type { EarningsFile, Fact } from "../types";
import { addDays, daysBetween } from "../calc/dates";

interface Series { meta: { type?: string[] }; [type: string]: unknown }
type Point = { asOfDate: string; reportedValue: { raw: number } } | null;

const INCOME = "NetIncomeCommonStockholders", SHARES = "OrdinarySharesNumber";
const PERIODS = [["quarterly", 90], ["annual", 364]] as const;
/** The same quarter can end some days apart in the two sources. */
const SLACK = 12;

export const fundamentalsUrl = (ticker: string, today: string) =>
  `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(ticker.replace(".", "-"))}` +
  `?type=${PERIODS.flatMap(([p]) => [p + INCOME, p + SHARES]).join(",")}&period1=1200000000&period2=${Date.parse(today) / 1000 + 86400}`;

/**
 * Recent earnings per share, worked out as net income over the average of the opening and closing share counts.
 * Yahoo states share counts in today's shares, so each figure counts as filed today.
 */
export function parseFundamentals(answer: unknown, today: string, sharesPerUnit = 1): { recent: Fact[]; shares: EarningsFile["shares"] } {
  const result = (answer as { timeseries?: { result?: Series[] } }).timeseries?.result ?? [];
  const points = (type: string) => ((result.find(r => r.meta.type?.[0] === type)?.[type] ?? []) as Point[]).filter(p => p !== null);
  const recent = PERIODS.flatMap(([period, days]) => {
    const counts = points(period + SHARES).map(p => ({ on: p.asOfDate, count: p.reportedValue.raw * sharesPerUnit }));
    const shares = new Map(counts.map((c, i) => {
      const before = counts[i - 1];
      return [c.on, before && daysBetween(before.on, c.on) <= days + SLACK ? (before.count + c.count) / 2 : c.count];
    }));
    return points(period + INCOME).flatMap((p): Fact[] => {
      const count = shares.get(p.asOfDate);
      return count ? [{ start: addDays(p.asOfDate, -days), end: p.asOfDate, values: [[today, Number((p.reportedValue.raw / count).toFixed(4))]], lastFiled: today }] : [];
    });
  });
  const last = points(`quarterly${SHARES}`).at(-1);
  return { recent, shares: last ? { filed: today, count: Math.round(last.reportedValue.raw * sharesPerUnit) } : null };
}

/** Yahoo only shows the last five quarters, so earlier answers are kept. Anything the filings cover is dropped. */
export function mergeRecent(filed: Fact[], stored: Fact[], fresh: Fact[]): Fact[] {
  const same = (a: Fact, b: Fact) => Math.abs(daysBetween(a.end, b.end)) <= SLACK && Math.abs(daysBetween(a.start, b.start)) <= 2 * SLACK;
  const kept = stored.filter(s => !fresh.some(f => same(f, s)));
  return [...kept, ...fresh].filter(r => !filed.some(f => same(f, r))).sort((a, b) => (a.end + a.start < b.end + b.start ? -1 : 1));
}
