import { unpackHistory } from "../../src/calc/history";
import { deviation, rate, YEARS } from "../../src/calc/rating";
import type { History, Row } from "../../src/types";
import { judge, summary } from "../../src/calc/verdict";
import { chart, type Chart, type Point } from "./chart";
import { renderMeasures } from "./measures";
import { VERSION } from "./version";

const dialog = document.querySelector<HTMLDialogElement>("dialog")!;
const $ = <T extends Element = HTMLElement>(q: string) => dialog.querySelector<T>(q)!;
const svg = $<SVGSVGElement>("svg.chart"), readout = $(".readout"), note = $(".chart-note");
const HEIGHT = 300;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthText = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const peText = (pe: number | null) => (pe === null ? "no data" : pe === 0 ? "loss" : pe.toFixed(2));

let row: Row | null = null, all: Point[] = [], years: 0 | 1 | 2 = 0, points: Point[] = [], drawn: Chart = { svg: "", xs: [], ys: [] }, at = -1;

function show(i: number | null) {
  const k = i ?? points.length - 1, p = points[k], stat = row!.windows[years];
  const guide = $(".chart .guide"), spot = $(".chart .spot"), on = i !== null && p !== undefined;
  guide?.setAttribute("visibility", on ? "visible" : "hidden");
  spot?.setAttribute("visibility", on && drawn.ys[k] != null ? "visible" : "hidden");
  if (on) {
    for (const a of ["x1", "x2"]) guide.setAttribute(a, String(drawn.xs[k]));
    if (drawn.ys[k] != null) { spot.setAttribute("cx", String(drawn.xs[k])); spot.setAttribute("cy", String(drawn.ys[k])); }
  }
  if (!p) { readout.textContent = ""; return; }
  const z = p.pe ? deviation(p.pe, stat) : null;
  const value = document.createElement("b");
  value.textContent = peText(p.pe);
  readout.replaceChildren(`${monthText(p.month)}: P/E `, value, z === null ? "" : `, ${Math.abs(z).toFixed(2)} standard deviations ${z < 0 ? "below" : "above"} average (${rate(p.pe, stat)})`);
}

function draw() {
  if (!row) return;
  points = all.slice(-(YEARS[years] * 12 + 1));
  const width = Math.max(280, Math.round($(".plot").clientWidth)), stat = row.windows[years];
  drawn = chart(points, stat, width, HEIGHT);
  svg.innerHTML = drawn.svg;
  svg.setAttribute("viewBox", `0 0 ${width} ${HEIGHT}`);
  svg.setAttribute("aria-label", `P/E of ${row.name} by month over ${YEARS[years]} years. Use the arrow keys to read each month.`);
  $(".plot").hidden = !drawn.svg;
  const notes = [
    !drawn.svg ? "There is no P/E history for this company yet." : stat ? "" : `No rating over ${YEARS[years]} years: too little earnings history, or too many months with a loss.`,
    points.some(p => p.pe === 0) ? "Gaps in the line are months with a loss." : "",
    points.some(p => p.pe === null) ? "Some months have no earnings data." : "",
    points.some(p => (p.pe ?? 0) > 70) ? "The scale tightens above 70, so that extreme values fit." : "",
  ];
  note.textContent = notes.filter(Boolean).join(" ");
  for (const b of dialog.querySelectorAll<HTMLElement>("[data-window]")) b.ariaPressed = String(Number(b.dataset.window) === years);
  $(".numbers tbody").replaceChildren(...points.toReversed().map(p => {
    const tr = document.createElement("tr");
    for (const text of [monthText(p.month), peText(p.pe)]) tr.appendChild(document.createElement("td")).textContent = text;
    return tr;
  }));
  at = points.length - 1;
  show(null);
}

/** Opens the window for a company, compared with the others in `rows`. The first drawing waits for its history to load. */
export async function openStock(r: Row, rows: Row[]): Promise<void> {
  row = r;
  all = [];
  $("h2").textContent = r.name;
  $(".about").textContent = [r.ticker, r.sector, r.industry].filter(Boolean).join(", ");
  $<HTMLAnchorElement>(".quote").href = `https://finance.yahoo.com/quote/${encodeURIComponent(r.ticker.replace(".", "-"))}/`;
  $(".plot").hidden = true;
  readout.textContent = "";
  note.textContent = "Loading...";
  $(".numbers tbody").replaceChildren();
  const verdicts = judge(r, rows);
  $(".measures tbody").innerHTML = renderMeasures(verdicts);
  $(".summary").textContent = `Against its sector: ${summary(verdicts)}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  try {
    const res = await fetch(`./history/${encodeURIComponent(r.ticker)}.json${VERSION}`);
    if (!res.ok) throw new Error(String(res.status));
    const past = unpackHistory((await res.json()) as History);
    if (row !== r) return; // another company was opened meanwhile
    // The table's own P/E is the newest point.
    all = [...past.filter(p => p.month < r.date.slice(0, 7)), { month: r.date.slice(0, 7), pe: r.eps === null ? null : (r.pe ?? 0) }];
    $(".plot").hidden = false;
    draw();
  } catch {
    if (row === r) note.textContent = "The history could not be loaded. Close this window and try again.";
  }
}

export function closeStock() {
  row = null;
  if (dialog.open) dialog.close();
}

/** Calls back when the reader closes the window with the button, Escape or a click outside. */
export function onClosed(done: () => void) {
  dialog.addEventListener("close", done);
}

$(".close").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
$(".windows").addEventListener("click", e => {
  const w = (e.target as HTMLElement).closest<HTMLElement>("[data-window]")?.dataset.window;
  if (w) { years = Number(w) as typeof years; draw(); }
});
function onPointer(e: PointerEvent) {
  const box = svg.getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * svg.viewBox.baseVal.width;
  const step = (drawn.xs.at(-1)! - drawn.xs[0]!) / Math.max(drawn.xs.length - 1, 1) || 1;
  at = Math.min(points.length - 1, Math.max(0, Math.round((x - drawn.xs[0]!) / step)));
  show(at);
}
svg.addEventListener("pointermove", onPointer);
svg.addEventListener("pointerdown", onPointer);
svg.addEventListener("pointerleave", () => show(null));
svg.addEventListener("focus", () => { if (svg.matches(":focus-visible")) show(at); });
svg.addEventListener("blur", () => show(null));
svg.addEventListener("keydown", e => {
  const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: points.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  at = Math.min(points.length - 1, Math.max(0, next));
  show(at);
});
let width = 0;
new ResizeObserver(() => {
  const now = $(".plot").clientWidth;
  if (now && now !== width && all.length) { width = now; draw(); }
}).observe($(".plot"));
