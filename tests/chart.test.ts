import { expect, test } from "bun:test";
import { chart, ticks, yearLabels } from "../site/src/chart";

const points = Array.from({ length: 61 }, (_, i) => ({ month: `${2021 + Math.floor((i + 11) / 12)}-${String(((i + 11) % 12) + 1).padStart(2, "0")}`, pe: 18 + (i % 5) }));

test("draws the line, the average and the rating zones", () => {
  const c = chart(points, { avg: 20, dev: 2 }, 720, 300);
  expect(c.svg).toContain("Average 20.00");
  for (const z of ["zone low", "zone under", "zone over", "zone high"]) expect(c.svg).toContain(z);
  expect(c.svg).not.toContain("NaN");
  expect(c.xs).toHaveLength(61);
});

test("higher P/Es sit higher, and a loss or a gap breaks the line", () => {
  const p = points.map((x, i) => ({ ...x, pe: i === 30 ? 0 : i === 40 ? null : x.pe }));
  const c = chart(p, null, 720, 300);
  expect(c.ys[1]!).toBeLessThan(c.ys[0]!);
  expect([c.ys[30], c.ys[40]]).toEqual([null, null]);
  expect(c.svg.match(/class="line" d="([^"]+)"/)![1]!.match(/M/g)).toHaveLength(3);
  expect(c.svg).not.toContain("zone");
});

test("a single month between gaps still shows as a dot", () => {
  const p = points.map((x, i) => ({ ...x, pe: i === 30 ? 20 : i > 25 && i < 35 ? null : x.pe }));
  expect(chart(p, null, 720, 300).svg).toContain(`class="lone"`);
});

test("extreme P/Es stay inside the chart without flattening the rest", () => {
  const c = chart(points.map((x, i) => (i === 60 ? { ...x, pe: 2790 } : x)), { avg: 20, dev: 2 }, 720, 300);
  expect(Math.min(...c.ys.filter(y => y !== null))).toBeGreaterThanOrEqual(0);
  expect(c.ys[0]! - c.ys[4]!).toBeGreaterThan(1);
});

test("ticks are round numbers inside the range, and stretch out for extreme values", () => {
  expect(ticks(10, 32)).toEqual([10, 15, 20, 25, 30]);
  expect(ticks(0, 330)).toEqual([0, 50, 100, 200, 500, 1000, 2000]);
});

test("year labels thin out when there are many years or little room", () => {
  expect(yearLabels(points, 600).map(l => l.year)).toEqual(["2022", "2023", "2024", "2025", "2026"]);
  expect(yearLabels(points, 150).length).toBeLessThan(4);
});

test("nothing to draw gives no chart instead of a broken one", () => {
  expect(chart([], null, 720, 300).svg).toBe("");
  expect(chart([{ month: "2026-01", pe: 0 }], null, 720, 300).svg).toBe("");
});
