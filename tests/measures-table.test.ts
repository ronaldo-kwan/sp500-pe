import { expect, test } from "bun:test";
import type { Verdict } from "../src/calc/verdict";
import { figure, renderMeasures } from "../site/src/measures";

const v = (over: Partial<Verdict>): Verdict => ({ key: "pe", now: 20, own: 18, sector: 25, label: "Good", ...over });

test("writes figures as multiples or percentages", () => {
  expect(figure("ev", 12.345)).toBe("12.3");
  expect(figure("debt", 0.666)).toBe("0.67");
  expect(figure("roe", 141.2)).toBe("141%");
  expect(figure("fcf", 2.71)).toBe("2.7%");
  expect(figure("growth", -8.04)).toBe("−8.0%");
  expect(figure("pe", null)).toBe("-");
});

test("shows the figure, the sector, the company's own average and a label", () => {
  const html = renderMeasures([v({})]);
  for (const part of ["P/E", "20.0", "25.0", "18.0", '<span class="tag good">Good</span>']) expect(html).toContain(part);
});

test("explains a missing figure in words", () => {
  expect(renderMeasures([v({ now: null, why: "loss", label: "Bad" })])).toContain("Loss");
  expect(renderMeasures([v({ key: "debt", now: null, why: "lender", label: null })])).toContain("Not useful for banks and insurers");
  expect(renderMeasures([v({ key: "roe", now: null, label: null })])).not.toContain("tag");
});
