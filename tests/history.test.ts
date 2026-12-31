import { expect, test } from "bun:test";
import { packHistory, unpackHistory } from "../src/calc/history";

test("a gap is null, a loss is 0, and both survive the round trip", () => {
  const packed = packHistory([{ date: "2026-08-31", pe: 20.123 }, { date: "2026-10-31", pe: null }, { date: "2026-11-30", pe: 22 }], "2026-12-30");
  expect(packed).toEqual({ from: "2026-08", pe: [20.12, null, 0, 22] });
  expect(unpackHistory(packed)).toEqual([
    { month: "2026-08", pe: 20.12 }, { month: "2026-09", pe: null }, { month: "2026-10", pe: 0 }, { month: "2026-11", pe: 22 },
  ]);
});

test("only the longest window is kept", () => {
  const months = Array.from({ length: 200 }, (_, i) => ({ date: new Date(Date.UTC(2010, i + 5, 0)).toISOString().slice(0, 10), pe: 10 })).filter(m => m.date < "2026-12-01");
  const packed = packHistory(months, "2026-12-30");
  expect(packed.from).toBe("2011-12");
  expect(unpackHistory(packed).at(-1)!.month).toBe("2026-11");
});

test("a company without any history packs to nothing", () => {
  expect(packHistory([], "2026-12-30")).toEqual({ from: "2026-12", pe: [] });
});
