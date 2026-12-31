import type { Fact } from "../types";
import { daysBetween } from "../calc/dates";

// Reads earnings per share from a company's own reports. The SEC's summary feed (sec.ts) leaves out figures that are
// split by share class and sometimes misses recent reports. The SEC only serves these files to clients with a contact.

export interface Filing { accn: string; filed: string; doc: string; inline: boolean }
/** The SEC lists filings as columns, in pages. */
export interface FilingPage { form: string[]; filingDate: string[]; accessionNumber: string[]; primaryDocument: string[]; isXBRL: number[]; isInlineXBRL: number[] }
export interface Submissions { filings: { recent: FilingPage; files: { name: string; filingTo: string }[] } }

export const submissionsUrl = (cik: number) => `https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`;
export const pageUrl = (name: string) => `https://data.sec.gov/submissions/${name}`;
const folder = (cik: number, accn: string) => `https://www.sec.gov/Archives/edgar/data/${cik}/${accn.replaceAll("-", "")}`;
export const indexUrl = (cik: number, f: Filing) => `${folder(cik, f.accn)}/index.json`;

export function listFilings(pages: FilingPage[], since: string): Filing[] {
  return pages.flatMap(p => p.form.flatMap((form, i): Filing[] => (/^10-[KQ]/.test(form) && p.isXBRL[i] && p.filingDate[i]! >= since
    ? [{ accn: p.accessionNumber[i]!, filed: p.filingDate[i]!, doc: p.primaryDocument[i]!, inline: !!p.isInlineXBRL[i] }] : [])))
    .sort((a, b) => (a.filed < b.filed ? -1 : 1));
}

/** `files` is the filing's folder, only needed for older filings that keep the data in a file of its own. */
export function instanceUrl(cik: number, f: Filing, files: string[]): string | null {
  const name = f.inline ? f.doc.replace(/\.htm$/, "_htm.xml") : files.find(n => /\d{8}\.xml$/.test(n));
  return name ? `${folder(cik, f.accn)}/${name}` : null;
}

const TAGS = ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted", "EarningsPerShareBasic",
  // Ares, a former partnership, still files its earnings per share under these.
  "NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted", "NetIncomeLossPerOutstandingLimitedPartnershipUnitBasicNetOfTax"];
/** Which share class to read when there is no company-wide figure, best first, and what to divide it by. */
const CLASSES: [string, number][] = [["CommonStockMember", 1], ["CommonClassAMember", 1]];
const OWN_CLASSES: Record<string, [string, number][]> = {
  "BRK.B": [["EquivalentClassBMember", 1], ["EquivalentClassAMember", 1500], ["CommonClassAMember", 1500]],
  HSY: [["CommonStockMember", 1], ["HersheyCommonStockMember", 1]],
  ARES: [...CLASSES, ["ClassACommonStockAndNonVotingCommonStockMember", 1]],
};

export function parseInstance(xml: string, filed: string, ticker: string): Fact[] {
  const classes = OWN_CLASSES[ticker] ?? CLASSES;
  const contexts = new Map<string, { start: string; end: string; rank: number; unit: number }>();
  for (const [, id, body] of xml.matchAll(/<(?:xbrli:)?context\s[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/(?:xbrli:)?context>/g)) {
    const start = body!.match(/startDate>\s*([\d-]{10})/)?.[1], end = body!.match(/endDate>\s*([\d-]{10})/)?.[1];
    if (!start || !end) continue;
    const days = daysBetween(start, end) + 1;
    if (days < 75 || days > 385) continue;
    const dims = [...body!.matchAll(/dimension="[^":]*:?([^"]+)"[^>]*>\s*(?:[^:<]*:)?([^<\s]+)/g)];
    if (!dims.length) { contexts.set(id!, { start, end, rank: 0, unit: 1 }); continue; }
    const at = dims.length === 1 && dims[0]![1] === "StatementClassOfStockAxis" ? classes.findIndex(([c]) => c === dims[0]![2]) : -1;
    if (at >= 0) contexts.set(id!, { start, end, rank: at + 1, unit: classes[at]![1] });
  }
  const best = new Map<string, { fact: Fact; rank: number }>();
  TAGS.forEach((tag, t) => {
    for (const [, attributes, text] of xml.matchAll(new RegExp(`<us-gaap:${tag}\\s([^>]*[^/])>\\s*(-?[\\d.]+)\\s*<`, "g"))) {
      const c = contexts.get(attributes!.match(/contextRef="([^"]+)"/)?.[1] ?? "");
      if (!c || !Number.isFinite(Number(text))) continue;
      const key = `${c.start}|${c.end}`, rank = t * 10 + c.rank;
      if ((best.get(key)?.rank ?? Infinity) <= rank) continue;
      best.set(key, { rank, fact: { start: c.start, end: c.end, values: [[filed, Number((Number(text) / c.unit).toFixed(4))]], lastFiled: filed } });
    }
  });
  return [...best.values()].map(b => b.fact);
}

/** One list out of several, with every distinct value a period was filed with. */
export function joinFacts(...lists: Fact[][]): Fact[] {
  const out = new Map<string, Fact>();
  for (const f of lists.flat()) {
    const key = `${f.start}|${f.end}`, old = out.get(key);
    if (!old) { out.set(key, f); continue; }
    const values = [...old.values, ...f.values].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).filter(([, v], i, all) => i === 0 || all[i - 1]![1] !== v);
    out.set(key, { ...f, values, lastFiled: old.lastFiled > f.lastFiled ? old.lastFiled : f.lastFiled });
  }
  return [...out.values()].sort((a, b) => (a.end + a.start < b.end + b.start ? -1 : 1));
}
