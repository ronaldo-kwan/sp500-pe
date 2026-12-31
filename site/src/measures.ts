import type { Why } from "../../src/types";
import type { Key, Verdict } from "../../src/calc/verdict";

const TEXT: Record<Key, { name: string; about: string }> = {
  pe: { name: "P/E", about: "Price against a year of earnings. Lower is cheaper." },
  ev: { name: "EV/EBITDA", about: "Value including debt against operating earnings. Lower is cheaper." },
  fcf: { name: "Free cash flow yield", about: "Cash left over in a year, as a share of the price. Higher is better." },
  growth: { name: "Earnings growth", about: "Earnings per share against a year ago. Higher is better." },
  roe: { name: "Return on equity", about: "Profit on the owners' money. Higher is better." },
  debt: { name: "Debt to equity", about: "Debt against the owners' money. Lower is safer." },
};
const WHY: Record<Why, string> = {
  loss: "Loss", before: "Was a loss a year ago", equity: "Debts are larger than assets", lender: "Not useful for banks and insurers",
};
const PERCENT: Key[] = ["fcf", "growth", "roe"];

export function figure(key: Key, n: number | null): string {
  if (n === null) return "-";
  const digits = key === "debt" ? 2 : Math.abs(n) >= 100 ? 0 : 1;
  return `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}${PERCENT.includes(key) ? "%" : ""}`;
}

export function renderMeasures(list: Verdict[]): string {
  return list.map(v => {
    const label = v.label ? `<span class="tag ${v.label.toLowerCase()}">${v.label}</span>` : "-";
    const now = v.now === null && v.why ? `<td class="why">${WHY[v.why]}</td>` : `<td class="now-figure">${figure(v.key, v.now)}</td>`;
    return `<tr><th scope="row">${TEXT[v.key].name}<small>${TEXT[v.key].about}</small></th>${now}<td>${figure(v.key, v.sector)}</td><td>${figure(v.key, v.own)}</td><td class="mid">${label}</td></tr>`;
  }).join("");
}
