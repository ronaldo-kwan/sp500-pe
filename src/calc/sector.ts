import type { Row } from "../types";

/** Each sector's total market value over its total earnings. Null when the sector lost money. */
export function sectorPes(rows: Pick<Row, "cik" | "sector" | "price" | "eps" | "cap">[]): Record<string, number | null> {
  const totals: Record<string, { cap: number; earnings: number }> = {};
  const seen = new Set<number>();
  for (const r of rows) {
    if (r.eps === null || r.cap === null || seen.has(r.cik)) continue;
    seen.add(r.cik);
    const t = (totals[r.sector] ??= { cap: 0, earnings: 0 });
    t.cap += r.cap;
    t.earnings += (r.cap / r.price) * r.eps;
  }
  return Object.fromEntries(Object.entries(totals).map(([s, t]) => [s, t.earnings > 0 ? t.cap / t.earnings : null]));
}
