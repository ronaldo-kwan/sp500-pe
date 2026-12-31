import type { EarningsFile, Fact } from "../types";
import { trailingEps } from "../calc/earnings";
import { addDays, addYears, daysBetween } from "../calc/dates";

interface Entry { start?: string; end: string; val: number; filed: string; accn?: string; form: string }
type Concepts = Record<string, { units: Record<string, Entry[]> }>;
export interface CompanyFacts { facts: Record<string, Concepts | undefined> }

export const factsUrl = (cik: number) => `https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, "0")}.json`;

const KEEP_YEARS = 18;
/** A quarter, plus the longest a company may take to file, and some days for the feed to catch up. */
const OVERDUE = 91 + 50;
/** A quarter, plus the fastest a company usually files. */
const NEXT_REPORT = 91 + 18;
const FRESH = 200;
/** Yearly and quarterly reports. Others, like merger documents, can carry another company's figures. */
const REPORTS = /^(10-|20-F|40-F)/;
const INCOME = ["NetIncomeLossAvailableToCommonStockholdersDiluted", "NetIncomeLossAvailableToCommonStockholdersBasic", "NetIncomeLoss"];
const DILUTED = "WeightedAverageNumberOfDilutedSharesOutstanding";

function entries(all: CompanyFacts[], tag: string, unit: string, space = "us-gaap"): Entry[] {
  return all.flatMap(f => Object.entries(f.facts[space]?.[tag]?.units ?? {}).flatMap(([u, rows]) => (u === unit ? rows.filter(r => REPORTS.test(r.form)) : [])));
}

/** Income over shares, matched within the same filing and period. */
function computed(all: CompanyFacts[]): Entry[] {
  const key = (e: Entry) => `${e.accn}|${e.start}|${e.end}`;
  const income = new Map<string, number>();
  for (const tag of INCOME) for (const e of entries(all, tag, "USD")) if (!income.has(key(e))) income.set(key(e), e.val);
  return entries(all, DILUTED, "shares").flatMap(e => {
    const i = income.get(key(e));
    return i === undefined || !(e.val > 0) ? [] : [{ ...e, val: Number((i / e.val).toFixed(4)) }];
  });
}

function toFacts(rows: Entry[], from: string): Map<string, Fact> {
  const out = new Map<string, Fact>();
  for (const e of rows.toSorted((a, b) => (a.filed < b.filed ? -1 : a.filed > b.filed ? 1 : 0))) {
    if (!e.start || e.end < from) continue;
    const days = daysBetween(e.start, e.end) + 1;
    if (days < 75 || days > 385) continue;
    const f = out.get(`${e.start}|${e.end}`);
    if (!f) out.set(`${e.start}|${e.end}`, { start: e.start, end: e.end, values: [[e.filed, e.val]], lastFiled: e.filed });
    else {
      if (f.values.at(-1)![1] !== e.val) f.values.push([e.filed, e.val]);
      f.lastFiled = e.filed;
    }
  }
  return out;
}

/** `all` holds the company's facts first, then those of any earlier SEC numbers. */
export function extractEarnings(all: CompanyFacts[], today: string): Pick<EarningsFile, "eps" | "shares"> & { covered: Set<string> } {
  const from = addYears(today, -KEEP_YEARS);
  // Best source first: a period uses the first one that has it.
  const sources = [
    entries(all, "EarningsPerShareDiluted", "USD/shares"),
    entries(all, "EarningsPerShareBasicAndDiluted", "USD/shares"),
    computed(all),
    entries(all, "EarningsPerShareBasic", "USD/shares"),
    entries(all, "IncomeLossFromContinuingOperationsPerDilutedShare", "USD/shares"),
  ];
  const eps = new Map<string, Fact>();
  for (const s of sources) for (const [k, f] of toFacts(s, from)) if (!eps.has(k)) eps.set(k, f);

  const newest = (rows: Entry[]) => rows.toSorted((a, b) => (a.end === b.end ? (a.filed < b.filed ? -1 : 1) : a.end < b.end ? -1 : 1)).at(-1);
  const cover = newest(entries(all, "EntityCommonStockSharesOutstanding", "shares", "dei"));
  const weighted = newest(entries(all, DILUTED, "shares"));
  const pick = cover && cover.val > 0 && daysBetween(cover.end, today) <= FRESH ? cover : weighted;
  return {
    eps: [...eps.values()].sort((a, b) => (a.end + a.start < b.end + b.start ? -1 : 1)),
    shares: pick ? { filed: pick.filed, count: pick.val } : null,
    covered: new Set(sources.flat().flatMap(e => e.accn ?? [])),
  };
}

export function isDue(file: EarningsFile | null, ciks: number[], today: string): boolean {
  if (!file || file.ciks.join() !== ciks.join()) return true;
  if (file.fetched >= today) return false;
  const last = [file.eps, file.direct, file.recent].map(l => l.at(-1)?.end ?? "").sort().at(-1);
  return !last || addDays(last, NEXT_REPORT) <= today;
}

/** True when a year or more of 12 month figures is missing somewhere in the longest window. */
export function hasGap(eps: Fact[], today: string): boolean {
  const ends = trailingEps(eps, []).map(t => t.end).filter(e => e >= addYears(today, -16));
  return ends.some((e, i) => i > 0 && e >= addYears(today, -15) && daysBetween(ends[i - 1]!, e) > 300);
}

/** True when the feed can't give the last 12 months, is missing a report that must be out by now, or the share count. */
export function isBehind(e: Pick<EarningsFile, "eps" | "shares">, today: string): boolean {
  const last = trailingEps(e.eps, []).at(-1)?.end;
  return !last || addDays(last, OVERDUE) < today || !e.shares || daysBetween(e.shares.filed, today) > FRESH;
}
