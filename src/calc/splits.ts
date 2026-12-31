import type { Fact, Split } from "../types";

/**
 * restatedBy: how much the company itself divided its old per share figures by. It equals the ratio for a split and 1
 * for a spin-off. When both happen on one day, what is left of the ratio is the spin-off's part.
 */
export interface KnownSplit extends Split { restatedBy: number }

const apart = (a: number, b: number) => Math.abs(Math.log(a / b));
/** Rounding and small corrections move the restated figures this much, on a log scale. */
const NOISE = 0.15;
const ENOUGH = 3;

/**
 * Yahoo lists spin-offs as splits with odd ratios, but companies only restate old earnings for real splits.
 * So each one is checked against figures that were filed both before and after it.
 */
export function classifySplits(splits: Split[], eps: Fact[]): KnownSplit[] {
  return splits.map((s, i) => {
    const next = splits[i + 1]?.date ?? "9999";
    const seen: number[] = [];
    for (const f of eps) {
      const before = f.values.findLast(([filed]) => filed < s.date);
      if (!before || f.lastFiled < s.date) continue;
      const after = f.values.find(([filed]) => filed >= s.date) ?? before;
      if (after[0] >= next) continue; // could be the next event's doing
      // Tiny figures are rounded to the cent, which hides the ratio.
      if (Math.abs(before[1]) >= 0.2 && before[1] / after[1] > 0 && after[1] !== 0) seen.push(before[1] / after[1]);
    }
    const looksLikeSplit = s.ratio >= 1.5 || s.ratio <= 0.67;
    if (!seen.length) return { ...s, restatedBy: looksLikeSplit ? s.ratio : 1 };
    const middle = seen.sort((a, b) => a - b)[Math.floor(seen.length / 2)]!;
    const nearest = apart(middle, s.ratio) < apart(middle, 1) ? s.ratio : 1;
    const plain = Number.isInteger(s.ratio) || Number.isInteger(Number((1 / s.ratio).toFixed(6)));
    const both = !plain && apart(middle, nearest) > NOISE && seen.length >= ENOUGH;
    return { ...s, restatedBy: both ? middle : nearest };
  });
}

/** The newest filed value of a per share figure, in today's shares. */
export function adjustFact(f: Fact, splits: KnownSplit[]): number {
  let value = f.values.at(-1)![1];
  for (const s of splits) {
    if (f.lastFiled < s.date) value /= s.restatedBy;
    if (f.end < s.date) value /= s.ratio / s.restatedBy;
  }
  return value;
}

/** A share count from a filing, in today's shares. Spin-offs do not change the count. */
export function adjustShares(count: number, filed: string, splits: KnownSplit[]): number {
  return splits.reduce((n, s) => (filed < s.date ? n * s.restatedBy : n), count);
}
