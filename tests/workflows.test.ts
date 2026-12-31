import { expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const read = (p: string) => readFileSync(join(root, ".github/workflows", p), "utf8");
interface Workflow { on: Record<string, unknown>; permissions?: object; jobs: Record<string, { needs?: string; permissions?: object; uses?: string }> }
const parse = (p: string) => Bun.YAML.parse(read(p)) as Workflow;

test("the daily update runs on weekdays after the US close, then deploys only if it worked", () => {
  const w = parse("daily.yml");
  expect(w.on.schedule).toEqual([{ cron: "43 22 * * 1-5" }]);
  expect(w.jobs.deploy).toMatchObject({ needs: "collect", uses: "./.github/workflows/deploy.yml" });
  expect(w.permissions).toEqual({ contents: "read" });
  expect(w.jobs.collect!.permissions).toEqual({ contents: "write", actions: "write" });
});

test("deploy can be called and rebuilds when the page's code changes", () => {
  const on = parse("deploy.yml").on as { push: { paths: string[] } };
  expect(on).toHaveProperty("workflow_call");
  for (const p of ["site/**", "src/calc/**", "src/types.ts", "scripts/build-site.ts"]) expect(on.push.paths).toContain(p);
});

test("every workflow pins Bun and installs from the lockfile", () => {
  for (const f of ["daily.yml", "deploy.yml", "test.yml"]) {
    expect(read(f)).toContain("bun-version-file: .bun-version");
    expect(read(f)).toContain("bun install --frozen-lockfile");
  }
});

test("the commit script is executable", () => {
  expect(statSync(join(root, "scripts/commit-push.sh")).mode & 0o111).not.toBe(0);
});
