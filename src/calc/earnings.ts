import type { Fact } from "../types";
import { addDays, daysBetween } from "./dates";
import { adjustFact, type KnownSplit } from "./splits";

/** Earnings per share over the 12 months to `end`, public from `known` on. */
export interface Trailing { end: string; known: string; eps: number }

interface Period { start: string; end: string; known: string; days: number; val: number }

/** Company years are 52 or 53 weeks, so matching dates can be some days apart. */
const SLACK = 12;
const close = (a: string, b: string) => Math.abs(daysBetween(a, b)) <= SLACK;
const YEAR = 365;
/** Reports are due within 60 days or so. Figures first seen later were comparisons in a later filing. */
const FILING_DELAY = 60;
/** After this many days without a newer figure, the last one no longer describes the company. */
const EXPIRES = 460;
/** Filings sometimes hold a total where a per share figure belongs. Real ones stay within this multiple of the usual. */
const ABSURD = 100;

export function trailingEps(facts: Fact[], splits: KnownSplit[]): Trailing[] {
  const all: Period[] = facts.map(f => {
    const due = addDays(f.end, FILING_DELAY), filed = f.values[0]![0];
    return { start: f.start, end: f.end, known: filed < due ? filed : due, days: daysBetween(f.start, f.end) + 1, val: adjustFact(f, splits) };
  });
  const sizes = all.map(p => Math.abs(p.val)).sort((a, b) => a - b);
  const usual = Math.max(sizes[Math.floor(sizes.length * 0.75)] ?? 0, 0.1);
  const periods = all.filter(p => Math.abs(p.val) <= usual * ABSURD);
  const years = periods.filter(p => p.days > 345 && p.days < 385);
  const parts = periods.filter(p => p.days <= 300 && p.days >= 75);
  const quarters = parts.filter(p => p.days <= 110);
  const byEnd = new Map<string, Period[]>();
  for (const p of [...years, ...parts]) byEnd.set(p.end, [...(byEnd.get(p.end) ?? []), p]);

  const out: Trailing[] = [];
  for (const [end, here] of byEnd) {
    const known = here.map(p => p.known).sort()[0]!;
    const eps = here.find(p => p.days > 345)?.val ?? rolled(here, years, parts) ?? fourQuarters(here, quarters);
    if (eps !== undefined) out.push({ end, known, eps: Number(eps.toFixed(6)) });
  }
  return out.sort((a, b) => (a.end < b.end ? -1 : 1));
}

/** Last full year + this year so far - the same stretch of last year. */
function rolled(here: Period[], years: Period[], parts: Period[]): number | undefined {
  for (const ytd of here.toSorted((a, b) => b.days - a.days)) {
    const year = years.find(y => close(addDays(y.end, 1), ytd.start));
    const before = year && parts.find(p => close(p.start, year.start) && close(addDays(p.end, YEAR), ytd.end) && Math.abs(p.days - ytd.days) <= SLACK);
    if (year && before) return year.val + ytd.val - before.val;
  }
  return undefined;
}

function fourQuarters(here: Period[], quarters: Period[]): number | undefined {
  let q = here.find(p => p.days <= 110);
  let sum = q?.val ?? 0;
  for (let i = 0; i < 3 && q; i++) {
    const start: string = q.start;
    q = quarters.find(p => close(addDays(p.end, 1), start));
    sum += q?.val ?? 0;
  }
  return q ? sum : undefined;
}

/** The newest 12 month figure that was public on a date. */
export function epsAt(series: Trailing[], date: string): number | null {
  const t = series.findLast(t => t.known <= date);
  return t && daysBetween(t.end, date) <= EXPIRES ? t.eps : null;
}
