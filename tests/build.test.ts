import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite, renderPage } from "../scripts/build-site";
import type { Latest } from "../src/types";

const root = join(import.meta.dir, "..");
const latest = JSON.parse(readFileSync(join(root, "data/latest.json"), "utf8")) as Latest;

test("the built page holds every company before any script runs", async () => {
  const out = mkdtempSync(join(tmpdir(), "sp500-pe-"));
  await buildSite(root, out);
  const html = readFileSync(join(out, "index.html"), "utf8");
  expect(html.match(/<th scope="row"/g)).toHaveLength(latest.rows.length);
  expect(html).not.toContain("{{");
  for (const f of ["app.js", "style.css", "data.json", "favicon.svg", ...latest.rows.map(r => `history/${r.ticker}.json`)]) expect(existsSync(join(out, f))).toBe(true);
});

test("each build's page asks for that build's own files, so a browser never mixes two versions", async () => {
  const out = mkdtempSync(join(tmpdir(), "sp500-pe-"));
  await buildSite(root, out);
  const html = readFileSync(join(out, "index.html"), "utf8");
  const [script, style] = [/app\.js\?v=(\w+)/, /style\.css\?v=(\w+)/].map(r => html.match(r)?.[1]);
  expect(script).toMatch(/^\w{8,}$/);
  expect(style).toBe(script);
  expect(readFileSync(join(out, "app.js"), "utf8")).toContain("import.meta.url");
});

test("every sector has an icon and a short name", async () => {
  const { SECTOR_SHORT, sectorId } = await import("../site/src/view");
  const page = readFileSync(join(root, "site/index.html"), "utf8");
  for (const s of Object.keys(latest.sectors)) {
    expect(SECTOR_SHORT).toHaveProperty(s);
    expect(page).toContain(`<symbol id="${sectorId(s)}"`);
  }
});

test("a placeholder nobody fills stops the build", () => {
  expect(() => renderPage("{{nope}}", latest, "1")).toThrow("nope");
});
