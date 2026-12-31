import type { History } from "../types";
import { addYears } from "./dates";
import { type MonthPe, YEARS } from "./rating";

const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const month = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;

/** One number per month from the longest window's start: null when unknown, 0 when the company was losing money. */
export function packHistory(history: MonthPe[], today: string): History {
  const from = addYears(today, -Math.max(...YEARS)).slice(0, 7);
  const kept = history.filter(m => m.date.slice(0, 7) >= from);
  if (!kept.length) return { from: today.slice(0, 7), pe: [] };
  const start = index(kept[0]!.date);
  const pe: (number | null)[] = Array.from({ length: index(kept.at(-1)!.date) - start + 1 }, () => null);
  for (const m of kept) pe[index(m.date) - start] = m.pe === null ? 0 : Number(m.pe.toFixed(2));
  return { from: month(start), pe };
}

export function unpackHistory(h: History): { month: string; pe: number | null }[] {
  return h.pe.map((pe, i) => ({ month: month(index(h.from) + i), pe }));
}
