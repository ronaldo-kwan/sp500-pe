import type { Company } from "../types";

export const COMPANIES_URL = "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv";

const cells = (line: string) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => m[1]?.replaceAll('""', '"') ?? m[2] ?? "");

export function parseCompanies(csv: string): Company[] {
  const [head = "", ...lines] = csv.trim().split(/\r?\n/);
  const names = cells(head);
  const col = (name: string) => {
    const i = names.indexOf(name);
    if (i < 0) throw new Error(`The company list has no "${name}" column`);
    return i;
  };
  const [ticker, name, sector, industry, cik] = [col("Symbol"), col("Security"), col("GICS Sector"), col("GICS Sub-Industry"), col("CIK")];
  const out = lines.map(cells).map(c => ({ ticker: c[ticker] ?? "", name: c[name] ?? "", sector: c[sector] ?? "", industry: c[industry] ?? "", cik: Number(c[cik]) }));
  if (out.length < 490 || out.length > 515) throw new Error(`The company list has ${out.length} companies, expected about 503`);
  const bad = out.find(c => !/^[A-Z.]+$/.test(c.ticker.replace(/\d/g, "")) || !c.name || !c.sector || !(c.cik > 0));
  if (bad) throw new Error(`The company list has a broken row: ${JSON.stringify(bad)}`);
  return out;
}
