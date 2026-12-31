import { expect, test } from "bun:test";
import { parsePrices } from "../src/collector/yahoo";

const at = (iso: string) => Date.parse(iso) / 1000;
const chart = (stamps: string[], close: (number | null)[], extra = {}) => ({
  chart: { result: [{ meta: { regularMarketPrice: 120, regularMarketTime: at("2026-12-30T21:00:00Z") }, timestamp: stamps.map(at), indicators: { quote: [{ close }] }, ...extra }] },
});
const daily = chart(Array.from({ length: 250 }, () => "2026-01-01T14:30:00Z"), Array.from({ length: 250 }, (_, i) => (i < 50 ? 1 : 100)));

test("reads the price, finished months, splits and the 200 day average", () => {
  const monthly = chart(["2026-10-01T04:00:00Z", "2026-11-01T04:00:00Z", "2026-12-01T05:00:00Z", "2026-12-30T21:00:00Z"], [10, 11, 12, 12],
    { events: { splits: { a: { date: at("2026-10-05T13:30:00Z"), numerator: 1, denominator: 8 } } } });
  expect(parsePrices(monthly, daily)).toEqual({
    price: 120, date: "2026-12-30", sma200: 100,
    months: [{ date: "2026-10-31", close: 10 }, { date: "2026-11-30", close: 11 }],
    splits: [{ date: "2026-10-05", ratio: 0.125 }],
  });
});

test("skips missing closes, and a short history has no 200 day average", () => {
  const p = parsePrices(chart(["2026-10-01T04:00:00Z", "2026-11-01T04:00:00Z"], [null, 11]), chart(["2026-12-29T14:30:00Z"], [5]));
  expect(p.months).toEqual([{ date: "2026-11-30", close: 11 }]);
  expect(p.sma200).toBeNull();
});

test("an empty answer is an error, not a price of nothing", () => {
  expect(() => parsePrices({ chart: { result: null } }, daily)).toThrow();
});
