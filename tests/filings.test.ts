import { expect, test } from "bun:test";
import { instanceUrl, joinFacts, listFilings, parseInstance } from "../src/collector/filings";
import type { Fact } from "../src/types";

const context = (id: string, start: string, end: string, ...dims: [string, string][]) => `<context id="${id}"><entity><identifier scheme="x">1</identifier>${
  dims.length ? `<segment>${dims.map(([a, m]) => `<xbrldi:explicitMember dimension="us-gaap:${a}">\n ${m}\n</xbrldi:explicitMember>`).join("")}</segment>` : ""
}</entity><period><startDate>\n${start}\n</startDate><endDate>${end}</endDate></period></context>`;
const eps = (tag: string, ctx: string, val: number | string) => `<us-gaap:${tag} contextRef="${ctx}" decimals="2" id="f${ctx}" unitRef="u">${val}</us-gaap:${tag}>`;
const CLASS = "StatementClassOfStockAxis";
const year = ["2025-01-01", "2025-12-31"] as const;
const read = (xml: string, ticker = "A") => parseInstance(`<xbrl>${xml}</xbrl>`, "2026-02-10", ticker).map(f => [f.end, f.values[0]![1]]);

test("the company-wide figure wins over a share class", () => {
  expect(read(context("a", ...year, [CLASS, "us-gaap:CommonClassBMember"]) + context("b", ...year) + eps("EarningsPerShareDiluted", "a", 9) + eps("EarningsPerShareDiluted", "b", 10))).toEqual([["2025-12-31", 10]]);
});

test("without one, the listed share class is used and other classes are not", () => {
  const xml = context("a", ...year, [CLASS, "v:CommonClassB1Member"]) + context("b", ...year, [CLASS, "us-gaap:CommonClassAMember"]) + eps("EarningsPerShareDiluted", "a", 19) + eps("EarningsPerShareDiluted", "b", 12);
  expect(read(xml)).toEqual([["2025-12-31", 12]]);
  expect(read(context("a", ...year, [CLASS, "v:CommonClassB1Member"]) + eps("EarningsPerShareDiluted", "a", 19))).toEqual([]);
});

test("Berkshire uses its class B figure, or a 1,500th of class A", () => {
  const a = context("a", ...year, [CLASS, "brka:EquivalentClassAMember"]) + eps("EarningsPerShareBasic", "a", 45_000);
  const b = context("b", ...year, [CLASS, "brka:EquivalentClassBMember"]) + eps("EarningsPerShareBasic", "b", 30.01);
  expect(read(a + b, "BRK.B")).toEqual([["2025-12-31", 30.01]]);
  expect(read(a, "BRK.B")).toEqual([["2025-12-31", 30]]);
});

test("figures for a subsidiary or a business segment are ignored", () => {
  expect(read(context("a", ...year, ["LegalEntityAxis", "duk:ProgressEnergyMember"]) + eps("EarningsPerShareDiluted", "a", 3))).toEqual([]);
  expect(read(context("a", ...year, [CLASS, "us-gaap:CommonClassAMember"], ["RestatementAxis", "x:AdjustmentMember"]) + eps("EarningsPerShareDiluted", "a", 3))).toEqual([]);
});

test("diluted wins over basic, and empty or odd-length figures are skipped", () => {
  const xml = context("a", ...year) + context("m", "2025-12-01", "2025-12-31") + eps("EarningsPerShareBasic", "a", 11) + eps("EarningsPerShareDiluted", "a", -1.5) + eps("EarningsPerShareDiluted", "m", 1) + `<us-gaap:EarningsPerShareDiluted contextRef="a" xsi:nil="true"/>`;
  expect(read(xml)).toEqual([["2025-12-31", -1.5]]);
});

test("lists the reports with data that were filed since a date, oldest first", () => {
  const page = { form: ["10-Q", "8-K", "10-K", "10-Q", "10-Q"], filingDate: ["2026-11-05", "2026-11-04", "2026-02-10", "2010-05-01", "2025-11-01"], accessionNumber: ["0-1", "0-2", "0-3", "0-4", "0-5"],
    primaryDocument: ["a-20260930.htm", "x.htm", "b.htm", "c.htm", "d.htm"], isXBRL: [1, 1, 1, 1, 0], isInlineXBRL: [1, 1, 0, 0, 0] };
  expect(listFilings([page], "2011-01-01").map(f => f.accn)).toEqual(["0-3", "0-1"]);
});

test("finds the data file of new and old filings", () => {
  const f = { accn: "0001403161-15-000013", filed: "2015-11-20", doc: "v093015.htm", inline: false };
  expect(instanceUrl(1403161, { ...f, inline: true, doc: "v-20260930.htm" }, [])).toBe("https://www.sec.gov/Archives/edgar/data/1403161/000140316115000013/v-20260930_htm.xml");
  expect(instanceUrl(1403161, f, ["FilingSummary.xml", "v-20150930_cal.xml", "v-20150930.xml", "v-20150930_lab.xml", "v-20150930.xsd"])).toEndWith("/v-20150930.xml");
  expect(instanceUrl(1403161, f, ["readme.txt"])).toBeNull();
});

test("joining keeps every filing's figure for a period, in order", () => {
  const f = (filed: string, val: number, end = "2025-12-31"): Fact => ({ start: "2025-01-01", end, values: [[filed, val]], lastFiled: filed });
  expect(joinFacts([f("2026-02-10", 8)], [f("2027-02-10", 4), f("2026-08-01", 5, "2026-06-30")])).toEqual([
    { start: "2025-01-01", end: "2025-12-31", values: [["2026-02-10", 8], ["2027-02-10", 4]], lastFiled: "2027-02-10" }, f("2026-08-01", 5, "2026-06-30"),
  ]);
  expect(joinFacts([f("2026-02-10", 8)], [f("2027-02-10", 8)])[0]).toMatchObject({ values: [["2026-02-10", 8]], lastFiled: "2027-02-10" });
});

test("Hershey's own name for its common stock counts, its class B does not", () => {
  const xml = context("a", ...year, [CLASS, "us-gaap:CommonClassBMember"]) + context("b", ...year, [CLASS, "hsy:HersheyCommonStockMember"]) + eps("EarningsPerShareDiluted", "a", 2.19) + eps("EarningsPerShareDiluted", "b", 2.32);
  expect(read(xml, "HSY")).toEqual([["2025-12-31", 2.32]]);
});

test("Ares files its earnings per share under partnership labels", () => {
  const xml = context("a", ...year, [CLASS, "ares:ClassACommonStockAndNonVotingCommonStockMember"]) + eps("NetIncomeLossPerOutstandingLimitedPartnershipUnitBasicNetOfTax", "a", 2.44) + eps("NetIncomeLossNetOfTaxPerOutstandingLimitedPartnershipUnitDiluted", "a", 2.42);
  expect(read(xml, "ARES")).toEqual([["2025-12-31", 2.42]]);
});
