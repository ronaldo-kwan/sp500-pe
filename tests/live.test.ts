import { expect, test } from "bun:test";
import { liveSources } from "../src/collector/live";

const company = { ticker: "V", name: "Visa", sector: "Financials", industry: "Payments", cik: 1403161 };
const quarter = (filed: string) => ({ form: ["10-Q"], filingDate: [filed], accessionNumber: [`a-${filed}`], primaryDocument: [`v-${filed}.htm`], isXBRL: [1], isInlineXBRL: [1] });
const xml = `<context id="c"><segment><explicitMember dimension="us-gaap:StatementClassOfStockAxis">us-gaap:CommonClassAMember</explicitMember></segment><period><startDate>2025-10-01</startDate><endDate>2026-09-30</endDate></period></context><us-gaap:EarningsPerShareDiluted contextRef="c" id="x">12.3</us-gaap:EarningsPerShareDiluted>`;

function setup(canRead: boolean, instance: () => string = () => xml) {
  const asked: string[] = [];
  const sec = async (url: string) => {
    asked.push(url);
    if (url.includes("companyfacts")) return JSON.stringify({ facts: {} });
    if (url.includes("submissions")) return JSON.stringify({ filings: { recent: quarter("2026-11-05"), files: [] } });
    return instance();
  };
  const yahoo = async () => JSON.stringify({ timeseries: { result: [] } });
  return { asked, sources: liveSources("2027-01-01", sec, yahoo, canRead, () => {}) };
}

test("reads a report the feed left out, and never reads it twice", async () => {
  const { asked, sources } = setup(true);
  const first = await sources.earnings(company, null);
  expect(first.direct.map(f => f.values[0]![1])).toEqual([12.3]);
  expect(first.read).toEqual(["a-2026-11-05"]);
  asked.length = 0;
  const again = await sources.earnings(company, { ...first, fetched: "2026-12-01", ciks: [] });
  expect(again.direct).toEqual(first.direct);
  expect(asked.some(u => u.includes("Archives"))).toBe(false);
});

test("without a contact it does not try to open reports", async () => {
  const { asked, sources } = setup(false);
  expect((await sources.earnings(company, null)).direct).toEqual([]);
  expect(asked.some(u => u.includes("Archives") || u.includes("submissions"))).toBe(false);
});

test("a refused report leaves the rest of the company's data in place", async () => {
  const { sources } = setup(true, () => { throw new Error("403 from www.sec.gov"); });
  expect((await sources.earnings(company, null)).direct).toEqual([]);
});
