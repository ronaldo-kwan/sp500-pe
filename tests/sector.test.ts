import { expect, test } from "bun:test";
import { sectorPes } from "../src/calc/sector";

const r = (cik: number, sector: string, price: number, eps: number | null, cap: number | null) => ({ cik, sector, price, eps, cap });

test("sector P/E is total value over total earnings, losses included", () => {
  const s = sectorPes([r(1, "Energy", 100, 10, 1000), r(2, "Energy", 50, -1, 500)]);
  expect(s.Energy).toBeCloseTo(1500 / (100 - 10));
});

test("two share classes of one company count once", () => {
  const s = sectorPes([r(1, "Tech", 100, 5, 1000), r(1, "Tech", 102, 5, 1020), r(2, "Tech", 10, 1, 1000)]);
  expect(s.Tech).toBeCloseTo(2000 / 150);
});

test("companies without earnings or size are skipped, and a sector in the red has no P/E", () => {
  const s = sectorPes([r(1, "A", 10, 1, 100), r(2, "A", 10, null, 100), r(3, "A", 10, 1, null), r(4, "B", 10, -1, 100)]);
  expect(s).toEqual({ A: 10, B: null });
});
