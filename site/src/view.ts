import { deviation, rate, type Rating } from "../../src/calc/rating";
import type { Latest, Row } from "../../src/types";

export const TABS = ["rating", "average", "deviation"] as const;
export const RATINGS: Rating[] = ["Low", "Under", "Fair", "Over", "High"];
export const SORTS = ["ticker", "name", "pe", "sector", "spread", "w0", "w1", "w2", "sma", "cap", "date"] as const;
/** How many of the largest companies to keep. 0 keeps all. */
export const TOPS = [0, 20, 50, 100, 200] as const;
export type Tab = (typeof TABS)[number];
export type Sort = (typeof SORTS)[number];

export interface State {
  tab: Tab;
  q: string;
  top: (typeof TOPS)[number];
  sector: string;
  rating: Rating | "";
  /** Which window the rating filter looks at: 0 is 5 years, 1 is 10, 2 is 15. */
  years: 0 | 1 | 2;
  sort: Sort;
  dir: "asc" | "desc";
  /** The ticker whose history is open. */
  stock: string;
}

export const defaults: State = { tab: "rating", q: "", top: 0, sector: "", rating: "", years: 0, sort: "cap", dir: "desc", stock: "" };

/** Names and sectors read best from A, numbers from the largest. */
export const firstDir = (s: Sort): State["dir"] => (s === "ticker" || s === "name" || s === "sector" ? "asc" : "desc");

const spread = (r: Row, d: Latest) => {
  const sector = d.sectors[r.sector];
  return r.pe === null || sector == null ? null : r.pe - sector;
};

function sortValue(r: Row, d: Latest, s: State): number | string | null {
  switch (s.sort) {
    case "spread": return spread(r, d);
    case "w0": case "w1": case "w2": {
      const w = r.windows[Number(s.sort[1]) as 0 | 1 | 2];
      return s.tab === "average" ? (w?.avg ?? null) : deviation(r.pe, w);
    }
    default: return r[s.sort];
  }
}

export function select(d: Latest, s: State): Row[] {
  const q = s.q.trim().toLowerCase();
  const flip = s.dir === "asc" ? 1 : -1;
  // Ranked over the whole index, so "Top 20" means the same 20 companies whatever else is filtered.
  const pool = s.top ? d.rows.toSorted((a, b) => (b.cap ?? 0) - (a.cap ?? 0)).slice(0, s.top) : d.rows;
  return pool
    .filter(r => (!q || r.ticker.toLowerCase().includes(q) || r.name.toLowerCase().includes(q))
      && (!s.sector || r.sector === s.sector) && (!s.rating || rate(r.pe, r.windows[s.years]) === s.rating))
    .map(r => ({ r, v: sortValue(r, d, s) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? 0 : a.v === null ? 1 : -1;
      const c = typeof a.v === "string" ? a.v.localeCompare(b.v as string) : a.v - (b.v as number);
      return c * flip || (b.r.cap ?? 0) - (a.r.cap ?? 0);
    })
    .map(x => x.r);
}

export function toQuery(s: State): string {
  const p = new URLSearchParams();
  for (const k of Object.keys(defaults) as (keyof State)[]) if (s[k] !== defaults[k]) p.set(k, String(s[k]));
  const text = p.toString();
  return text && `?${text}`;
}

export function fromQuery(query: string): State {
  const p = new URLSearchParams(query);
  const one = <T extends string>(k: keyof State, allowed: readonly T[]): T => {
    const v = p.get(k) as T;
    return allowed.includes(v) ? v : (String(defaults[k]) as T);
  };
  return {
    tab: one("tab", TABS), q: p.get("q") ?? "", top: Number(one("top", TOPS.map(String))) as State["top"], sector: p.get("sector") ?? "", rating: one<Rating | "">("rating", RATINGS),
    years: Number(one("years", ["0", "1", "2"])) as State["years"], sort: one("sort", SORTS), dir: one("dir", ["asc", "desc"]), stock: p.get("stock") ?? "",
  };
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ENTITIES[c]!);
const signed = (n: number, unit = "") => `${n < 0 ? "\u2212" : "+"}${Math.abs(n).toFixed(2)}${unit}`;
export const capText = (n: number) => (n >= 1e12 ? `${(n / 1e12).toFixed(2)}T` : `${(n / 1e9).toFixed(2)}B`);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayText = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

export const SECTOR_SHORT: Record<string, string> = {
  "Communication Services": "Comms", "Consumer Discretionary": "Discretionary", "Consumer Staples": "Staples", "Energy": "Energy",
  "Financials": "Financials", "Health Care": "Health", "Industrials": "Industrials", "Information Technology": "Tech",
  "Materials": "Materials", "Real Estate": "Real estate", "Utilities": "Utilities",
};
export const sectorId = (s: string) => s.toLowerCase().replaceAll(" ", "-");

const NONE = `<span class="none">-</span>`;

function windowCell(r: Row, i: 0 | 1 | 2, tab: Tab): string {
  const w = r.windows[i];
  if (tab === "average") return w ? w.avg.toFixed(2) : NONE;
  const z = deviation(r.pe, w), label = rate(r.pe, w);
  if (!w || z === null || !label) return NONE;
  const tip = `Average ${w.avg.toFixed(2)}, now ${signed(z)} standard deviations`;
  return `<span class="tag ${label.toLowerCase()}" title="${tip}">${tab === "rating" ? label : signed(z)}</span>`;
}

export function renderRows(d: Latest, s: State): string {
  return select(d, s).map(r => {
    const gap = spread(r, d), sector = d.sectors[r.sector];
    const pe = r.pe !== null ? r.pe.toFixed(2) : `<span class="none" title="${r.eps === null ? "No earnings data" : "Lost money over the last 12 months"}">-</span>`;
    return `<tr>
<td class="ticker">${esc(r.ticker)}</td>
<th scope="row" class="name"><a href="?stock=${encodeURIComponent(r.ticker)}">${esc(r.name)}</a></th>
<td class="pe">${pe}</td>
<td class="sector" title="${esc(r.sector)}${sector == null ? "" : `, P/E ${sector.toFixed(2)}`}"><svg aria-hidden="true"><use href="#${sectorId(r.sector)}"/></svg><span>${esc(SECTOR_SHORT[r.sector] ?? r.sector)}</span></td>
<td class="num ${gap === null ? "" : gap > 0 ? "bad" : "good"}">${gap === null ? NONE : signed(gap)}</td>
<td class="win">${windowCell(r, 0, s.tab)}</td><td class="win">${windowCell(r, 1, s.tab)}</td><td class="win">${windowCell(r, 2, s.tab)}</td>
<td class="num ${r.sma === null ? "" : r.sma < 0 ? "bad" : "good"}">${r.sma === null ? NONE : signed(r.sma, "%")}</td>
<td class="num">${r.cap === null ? NONE : capText(r.cap)}</td>
<td class="num date">${dayText(r.date)}</td></tr>`;
  }).join("");
}
