import type { Latest } from "../../src/types";
import { closeStock, onClosed, openStock } from "./dialog";
import { VERSION } from "./version";
import { defaults, firstDir, fromQuery, renderRows, type Sort, type State, toQuery } from "./view";

const $ = <T extends Element = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const form = $<HTMLFormElement>(".controls"), body = $("tbody"), clear = $(".clear");
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
const GROUPS = { rating: "P/E Evaluation", average: "Average P/E", deviation: "Deviation vs average" };

const data = (await (await fetch(`./data.json${VERSION}`)).json()) as Latest;
let state = fromQuery(location.search);

function draw() {
  body.innerHTML = renderRows(data, state);
  const n = body.childElementCount;
  $("output").textContent = `${n} ${n === 1 ? "company" : "companies"}`;
  $(".empty").hidden = n > 0;
  clear.hidden = !(state.q || state.top || state.sector || state.rating);
  $("#group").textContent = GROUPS[state.tab];
  for (const b of document.querySelectorAll<HTMLElement>("[data-tab]")) b.ariaPressed = String(b.dataset.tab === state.tab);
  for (const th of document.querySelectorAll<HTMLElement>("[data-sort]")) {
    if (th.dataset.sort === state.sort) th.ariaSort = state.dir === "asc" ? "ascending" : "descending";
    else th.removeAttribute("aria-sort");
  }
}

function fill() {
  for (const k of ["q", "top", "sector", "rating", "years"] as const) field(k).value = String(state[k]);
}

function update(change: Partial<State>) {
  state = { ...state, ...change };
  history.replaceState(null, "", toQuery(state) || location.pathname);
  draw();
}

form.addEventListener("submit", e => e.preventDefault());
form.addEventListener("input", () => update({
  q: field("q").value, top: Number(field("top").value) as State["top"], sector: field("sector").value, rating: field("rating").value as State["rating"], years: Number(field("years").value) as State["years"],
}));
form.addEventListener("click", e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]")?.dataset.tab;
  if (tab) update({ tab: tab as State["tab"] });
});
clear.addEventListener("click", () => {
  update({ q: "", top: 0, sector: "", rating: "", years: defaults.years });
  fill();
  field("q").focus();
});
$("thead").addEventListener("click", e => {
  const sort = (e.target as HTMLElement).closest<HTMLElement>("[data-sort]")?.dataset.sort as Sort | undefined;
  if (sort) update({ sort, dir: sort !== state.sort ? firstDir(sort) : state.dir === "asc" ? "desc" : "asc" });
});


/** Shows what the link asks for. Opening a company adds a step to the browser's history, so Back closes it. */
function follow() {
  state = fromQuery(location.search);
  if (!(state.sector in data.sectors)) state.sector = "";
  fill();
  draw();
  const row = data.rows.find(r => r.ticker === state.stock);
  if (row) void openStock(row, data.rows);
  else { state.stock = ""; closeStock(); }
}
body.addEventListener("click", e => {
  const link = (e.target as HTMLElement).closest<HTMLAnchorElement>(".name a");
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  state.stock = new URL(link.href).searchParams.get("stock")!;
  history.pushState({ opened: true }, "", toQuery(state));
  void openStock(data.rows.find(r => r.ticker === state.stock)!, data.rows);
});
onClosed(() => {
  if (!state.stock) return;
  if (history.state?.opened) history.back();
  else update({ stock: "" });
});
addEventListener("popstate", follow);
if (location.search) follow(); // the page already holds the default table
else fill();
