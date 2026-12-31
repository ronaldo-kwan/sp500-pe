import { compress } from "../../src/calc/rating";
import type { WindowStat } from "../../src/types";

/** pe is null when unknown and 0 when the company was losing money. */
export interface Point { month: string; pe: number | null }
export interface Chart { svg: string; xs: number[]; ys: (number | null)[] }

const M = { left: 44, right: 50, top: 12, bottom: 28 };
const LADDER = [0, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const LINEAR_UP_TO = 70;
const ZONES = [["low", -Infinity, -2], ["under", -2, -1], ["fair", -1, 1], ["over", 1, 2], ["high", 2, Infinity]] as const;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Round P/E values for the axis. The range is on the compressed scale, which is plain up to 70 and tightens above. */
export function ticks(lo: number, hi: number): number[] {
  if (hi > LINEAR_UP_TO) {
    const out: number[] = [];
    for (const v of LADDER) {
      const at = v === 0 ? 0 : compress(v);
      const last = out.at(-1);
      if (at >= lo && at <= hi && (last === undefined || at - (last && compress(last)) >= (hi - lo) / 8)) out.push(v);
    }
    return out;
  }
  const raw = (hi - lo) / 5, size = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * size).find(s => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Number(v.toFixed(2)));
  return out;
}

/** The Januaries to label, as many as fit side by side. */
export function yearLabels(points: Point[], width: number): { i: number; year: string }[] {
  const all = points.flatMap((p, i) => (p.month.endsWith("-01") ? [{ i, year: p.month.slice(0, 4) }] : []));
  const every = Math.max(1, Math.ceil(46 / ((width / Math.max(points.length - 1, 1)) * 12)));
  return all.filter((_, i) => (all.length - 1 - i) % every === 0);
}

export function chart(points: Point[], stat: WindowStat | null, width: number, height: number): Chart {
  const values = points.map(p => (p.pe ? compress(p.pe) : null));
  const known = values.filter(v => v !== null);
  if (!known.length) return { svg: "", xs: [], ys: [] };
  const w = width - M.left - M.right, h = height - M.top - M.bottom, bottom = M.top + h, right = M.left + w;

  let lo = Math.min(...known, ...(stat ? [stat.avg - 2.6 * stat.dev] : []));
  let hi = Math.max(...known, ...(stat ? [stat.avg + 2.6 * stat.dev] : []));
  const pad = (hi - lo) * 0.05 || 1;
  lo = Math.max(0, lo - pad);
  hi += pad;
  const y = (v: number) => M.top + ((hi - v) / (hi - lo)) * h;
  const inside = (n: number) => Math.min(bottom, Math.max(M.top, n));
  const xs = points.map((_, i) => M.left + (points.length === 1 ? w / 2 : (i / (points.length - 1)) * w));
  const ys = values.map(v => (v === null ? null : y(v)));
  const out: string[] = [];

  if (stat && stat.dev > 0) {
    for (const [name, from, to] of ZONES) {
      const top = inside(y(stat.avg + to * stat.dev)), end = inside(y(stat.avg + from * stat.dev));
      if (name !== "fair") out.push(`<rect class="zone ${name}" x="${M.left}" y="${r1(top)}" width="${w}" height="${r1(end - top)}"/>`);
      if (end - top >= 13) out.push(`<text class="zone-name" x="${right + 8}" y="${r1((top + end) / 2 + 4)}">${name[0]!.toUpperCase()}${name.slice(1)}</text>`);
    }
  }
  for (const t of ticks(lo, hi)) {
    const at = r1(y(t && compress(t)));
    out.push(`<line class="grid" x1="${M.left}" x2="${right}" y1="${at}" y2="${at}"/><text class="tick" x="${M.left - 8}" y="${at + 4}" text-anchor="end">${t.toLocaleString("en-US")}</text>`);
  }
  for (const l of yearLabels(points, w)) out.push(`<text class="tick" x="${r1(xs[l.i]!)}" y="${height - 8}" text-anchor="middle">${l.year}</text>`);
  if (stat) {
    const at = r1(y(stat.avg));
    out.push(`<line class="average" x1="${M.left}" x2="${right}" y1="${at}" y2="${at}"/>`);
  }

  let path = "";
  ys.forEach((v, i) => {
    if (v === null) return;
    const starts = ys[i - 1] == null;
    path += `${starts ? "M" : "L"}${r1(xs[i]!)} ${r1(v)}`;
    if (starts && ys[i + 1] == null && i < ys.length - 1) out.push(`<circle class="lone" cx="${r1(xs[i]!)}" cy="${r1(v)}" r="1.5"/>`);
  });
  out.push(`<path class="line" d="${path}"/>`);
  if (stat) out.push(`<text class="average-name" x="${M.left + 8}" y="${r1(y(stat.avg)) - 6}">Average ${stat.avg.toFixed(2)}</text>`);
  const last = ys.at(-1);
  if (last != null) out.push(`<circle class="now" cx="${r1(xs.at(-1)!)}" cy="${r1(last)}" r="4.5"/>`);
  out.push(`<line class="guide" y1="${M.top}" y2="${bottom}" visibility="hidden"/><circle class="spot" r="4.5" visibility="hidden"/>`);
  return { svg: out.join(""), xs, ys };
}
