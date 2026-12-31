import type { WindowStat } from "../types";
import { addDays, addYears } from "./dates";
import { epsAt, type Trailing } from "./earnings";

/** pe is null in months when the company was losing money. */
export interface MonthPe { date: string; pe: number | null }
export type Rating = "Low" | "Under" | "Fair" | "Over" | "High";

export const YEARS = [5, 10, 15] as const;
const TRIM = 0.1;
const MIN_PROFITABLE = 0.6;
const MIN_KNOWN = 0.9;
/** History may start up to one quarter into the window. */
const START_SLACK = 92;

/** Softens extreme P/Es, which come from earnings close to zero, so that one bad year can't set the average. */
export function compress(pe: number): number {
  if (pe > 70) return 70 * (1 + Math.log(pe / 70));
  if (pe < 1) return 1 / (1 + Math.log(1 / pe));
  return pe;
}

/** Months before the first known earnings are left out. */
export function monthlyPe(months: { date: string; close: number }[], earnings: Trailing[]): MonthPe[] {
  return months.flatMap(m => {
    const eps = epsAt(earnings, m.date);
    return eps === null ? [] : [{ date: m.date, pe: eps > 0 ? m.close / eps : null }];
  });
}

export function windowStat(history: MonthPe[], years: number, today: string): WindowStat | null {
  const from = addYears(today, -years);
  const inside = history.filter(m => m.date >= from);
  if (!inside.length || inside[0]!.date > addDays(from, START_SLACK)) return null;
  if (inside.length < years * 12 * MIN_KNOWN) return null;
  const pes = inside.flatMap(m => (m.pe === null ? [] : [compress(m.pe)])).sort((a, b) => a - b);
  if (pes.length < years * 12 * MIN_PROFITABLE) return null;
  const cut = Math.floor(pes.length * TRIM);
  const kept = pes.slice(cut, pes.length - cut);
  const avg = kept.reduce((a, b) => a + b, 0) / kept.length;
  return { avg, dev: Math.sqrt(kept.reduce((a, b) => a + (b - avg) ** 2, 0) / kept.length) };
}

/** Distance from the average, in standard deviations. */
export function deviation(pe: number | null, w: WindowStat | null): number | null {
  return pe === null || w === null || w.dev === 0 ? null : (compress(pe) - w.avg) / w.dev;
}

export function rate(pe: number | null, w: WindowStat | null): Rating | null {
  const z = deviation(pe, w);
  if (z === null) return null;
  if (z > 2) return "High";
  if (z > 1) return "Over";
  if (z < -2) return "Low";
  return z < -1 ? "Under" : "Fair";
}
