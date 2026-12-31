import { expect, test } from "bun:test";
import { adjustFact, classifySplits } from "../src/calc/splits";
import type { Fact } from "../src/types";

const fact = (end: string, values: [string, number][], lastFiled = values.at(-1)![0]): Fact =>
  ({ start: `${Number(end.slice(0, 4)) - 1}${end.slice(4)}`, end, values, lastFiled });

test("a split whose old earnings were restated is a real split", () => {
  const eps = [fact("2013-09-28", [["2013-10-30", 39.75], ["2014-10-27", 5.68]])];
  expect(classifySplits([{ date: "2014-06-09", ratio: 7 }], eps)).toEqual([{ date: "2014-06-09", ratio: 7, restatedBy: 7 }]);
});

test("an adjustment that left old earnings alone is a spin-off, even at a clean ratio", () => {
  const eps = [fact("2022-12-31", [["2023-02-10", 6]], "2024-02-02")];
  expect(classifySplits([{ date: "2023-06-01", ratio: 1.281 }], eps)[0]!.restatedBy).toBe(1);
  expect(classifySplits([{ date: "2023-06-01", ratio: 2 }], eps)[0]!.restatedBy).toBe(1);
});

test("an odd ratio still counts as a split when the filings say so (Alphabet, 1.998)", () => {
  const eps = [fact("2013-12-31", [["2014-02-12", 38.13], ["2015-02-09", 19.07]])];
  expect(classifySplits([{ date: "2014-04-03", ratio: 1.998 }], eps)[0]!.restatedBy).toBe(1.998);
});

test("without evidence, big ratios are splits and small ones spin-offs", () => {
  const r = classifySplits([{ date: "2026-12-01", ratio: 4 }, { date: "2026-12-02", ratio: 1.04 }, { date: "2026-12-03", ratio: 0.125 }], []);
  expect(r.map(s => s.restatedBy)).toEqual([4, 1, 0.125]);
});

test("a split scales values filed before it, not restated ones", () => {
  const s = [{ date: "2014-06-09", ratio: 7, restatedBy: 7 }, { date: "2020-08-31", ratio: 4, restatedBy: 4 }];
  expect(adjustFact(fact("2012-09-29", [["2012-10-31", 44.15], ["2014-10-27", 6.31]]), s)).toBeCloseTo(6.31 / 4);
  expect(adjustFact(fact("2009-09-26", [["2009-10-27", 6.29], ["2010-01-25", 9.08]]), s)).toBeCloseTo(9.08 / 28);
  expect(adjustFact(fact("2021-09-25", [["2021-10-29", 5.61]]), s)).toBe(5.61);
});

test("a spin-off scales periods that ended before it, whenever they were filed", () => {
  const s = [{ date: "2023-01-04", ratio: 1.281, restatedBy: 1 }];
  expect(adjustFact(fact("2022-12-31", [["2023-02-10", 6]]), s)).toBeCloseTo(6 / 1.281);
  expect(adjustFact(fact("2023-12-31", [["2024-02-02", 8]]), s)).toBe(8);
});

test("a reverse split and a spin-off on the same day are told apart (Honeywell, 2026)", () => {
  const eps = [
    fact("2025-09-30", [["2025-10-23", 7.52], ["2026-10-22", 15.04]]),
    fact("2025-06-30", [["2025-07-24", 5.86], ["2026-10-22", 11.72]]),
    fact("2025-03-31", [["2025-04-24", 2.22], ["2026-10-22", 4.44]]),
  ];
  const [s] = classifySplits([{ date: "2026-06-29", ratio: 0.9535 }], eps);
  expect(s!.restatedBy).toBeCloseTo(0.5);
  // Filed before: doubled by the reverse split, then shrunk by the spin-off. Restated: only shrunk.
  expect(adjustFact(fact("2025-12-31", [["2026-02-17", 7.36]]), [s!])).toBeCloseTo(7.36 / 0.9535);
  expect(adjustFact(eps[0]!, [s!])).toBeCloseTo(15.04 / 1.907);
});

test("a restatement is credited to the event right before it, not to earlier ones (DuPont, 2019)", () => {
  const eps = [1, 2, 3].map(m => fact(`2018-0${m * 3}-30`, [["2019-02-11", 0.5 * m], ["2019-08-01", 1.5 * m]]));
  const r = classifySplits([{ date: "2019-04-02", ratio: 1.487 }, { date: "2019-06-03", ratio: 0.472 }], eps);
  expect(r[0]!.restatedBy).toBe(1);
  expect(r[1]!.restatedBy).toBeCloseTo(1 / 3);
});

test("a plain 4 for 1 split is never read as a mix", () => {
  const eps = [1, 2, 3].map(m => fact(`2021-0${m * 3}-30`, [["2022-02-11", 1], ["2022-08-01", 0.3]]));
  expect(classifySplits([{ date: "2022-06-13", ratio: 4 }], eps)[0]!.restatedBy).toBe(4);
});
