import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { dayText, defaults, esc, renderRows } from "../site/src/view";
import type { Histories, Latest } from "../src/types";

/** Fills the page template with the default table, so that it shows at once and works without scripts. */
export function renderPage(template: string, data: Latest, version: string): string {
  const sectors = Object.entries(data.sectors).sort(([a], [b]) => a.localeCompare(b))
    .map(([s, pe]) => `<option value="${esc(s)}">${esc(s)}${pe === null ? "" : ` (P/E ${pe.toFixed(1)})`}</option>`).join("");
  const values: Record<string, string> = {
    version, updated: data.updated, updatedText: `${dayText(data.updated)} ${data.updated.slice(0, 4)}`,
    sectors, count: String(data.rows.length), rows: renderRows(data, defaults),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    const v = values[k];
    if (v === undefined) throw new Error(`The page asks for "${k}", which is not provided`);
    return v;
  });
}

export async function buildSite(root: string, outDir: string): Promise<void> {
  const out = resolve(outDir), site = join(root, "site");
  if (out === resolve(root) || out === "/") throw new Error(`Refusing to build into ${out}`);
  const data = JSON.parse(readFileSync(join(root, "data/latest.json"), "utf8")) as Latest;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "data.json"), JSON.stringify(data));
  mkdirSync(join(out, "history"));
  const histories = JSON.parse(readFileSync(join(root, "data/history.json"), "utf8")) as Histories;
  for (const [ticker, h] of Object.entries(histories)) writeFileSync(join(out, "history", `${ticker}.json`), JSON.stringify(h));
  cpSync(join(site, "style.css"), join(out, "style.css"));
  cpSync(join(site, "public"), out, { recursive: true });
  const built = await Bun.build({ entrypoints: [join(site, "src/app.ts")], outdir: out, minify: true, target: "browser" });
  if (!built.success) throw new AggregateError(built.logs, "Bundling the page's script failed");
  // Browsers keep files for some minutes. A new address for each build stops them from mixing old files with a new page.
  const hash = new Bun.CryptoHasher("sha256");
  for (const f of ["app.js", "style.css", "data.json"]) hash.update(readFileSync(join(out, f)));
  hash.update(readFileSync(join(root, "data/history.json")));
  writeFileSync(join(out, "index.html"), renderPage(readFileSync(join(site, "index.html"), "utf8"), data, hash.digest("hex").slice(0, 12)));
}

if (import.meta.main) {
  await buildSite(process.cwd(), "dist");
  console.log("Built dist/");
}
