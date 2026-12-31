import type { Measure, Measures, Row, Why } from "../types";

export type Label = "Good" | "Average" | "Bad";
export type Key = "pe" | keyof Measures;
export interface Verdict { key: Key; now: number | null; own: number | null; sector: number | null; why?: Why; label: Label | null }

/** Whether a lower figure is better, and whether a figure below zero is bad on its own. */
const RULES: Record<Key, { lower: boolean; negativeIsBad: boolean }> = {
  pe: { lower: true, negativeIsBad: false }, ev: { lower: true, negativeIsBad: false }, fcf: { lower: false, negativeIsBad: true },
  growth: { lower: false, negativeIsBad: true }, roe: { lower: false, negativeIsBad: true }, debt: { lower: true, negativeIsBad: false },
};
export const KEYS = Object.keys(RULES) as Key[];
/** Fewer companies than this are not enough to compare with. */
const ENOUGH = 8;
/** With this much debt to equity there is so little equity that any profit looks like a high return on it. */
const HARDLY_ANY_EQUITY = 10;

function read(r: Row, key: Key): Measure {
  if (key !== "pe") return r.measures?.[key] ?? { now: null, own: null };
  return { now: r.pe, own: r.windows[0]?.avg ?? null, ...(r.pe === null && r.eps !== null && { why: "loss" as const }) };
}

/** Labels each measure by where the company stands in its sector: the best third is good, the worst third is bad. */
export function judge(row: Row, rows: Row[]): Verdict[] {
  const peers = [...new Map(rows.filter(r => r.sector === row.sector).map(r => [r.cik, r])).values()];
  return KEYS.map(key => {
    const { now, own, why } = read(row, key), { lower, negativeIsBad } = RULES[key];
    const all = peers.flatMap(r => read(r, key).now ?? []).sort((a, b) => a - b), n = all.length;
    const sector = n < ENOUGH ? null : (all[Math.floor((n - 1) / 2)]! + all[Math.ceil((n - 1) / 2)]!) / 2;
    let label: Label | null = null;
    if (why === "loss" || (now !== null && now < 0 && negativeIsBad)) label = "Bad";
    else if (now !== null && sector !== null) {
      const below = all.filter(v => v < now).length, same = all.filter(v => v === now).length;
      const place = (below + same / 2) / n, better = lower ? place : 1 - place;
      label = better < 1 / 3 ? "Good" : better > 2 / 3 ? "Bad" : "Average";
      if (key === "roe" && label === "Good" && (row.measures?.debt.now ?? 0) >= HARDLY_ANY_EQUITY) label = "Average";
    }
    return { key, now, own, sector, ...(why && { why }), label };
  });
}

export function summary(list: Verdict[]): string {
  const count = (l: Label) => list.filter(v => v.label === l).length;
  return `${count("Good")} good, ${count("Average")} average, ${count("Bad")} bad`;
}
