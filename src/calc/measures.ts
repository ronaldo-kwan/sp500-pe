import type { Books, Measure, Measures, Prices, Why } from "../types";
import { addDays, addYears, daysBetween } from "./dates";
import type { Trailing } from "./earnings";

export interface MeasureInput {
  industry: string;
  books: Books | null;
  cap: number | null;
  price: number;
  date: string;
  months: Prices["months"];
  /** Earnings per share over the last 12 months, and every such figure before it. */
  eps: number | null;
  earnings: Trailing[];
}

/** Their debt and cash flow are customers' money moving through, so these measures say nothing about them. */
const LENDERS = /Banks|Brokerage|Consumer Finance|Mortgage|Insurance$|Reinsurance/;
const TOO_OLD = 460;
const MIN_YEARS = 3;
const SLACK = 20;

const missing = (why?: Why): Measure => ({ now: null, own: null, ...(why && { why }) });
const round = (n: number) => Number(n.toFixed(2));
const over = (a: number | null, b: number | null) => (a === null || b === null || b <= 0 ? null : a / b);
const average = (list: (number | null)[]) => {
  const known = list.filter(n => n !== null);
  return known.length >= MIN_YEARS ? round(known.reduce((a, b) => a + b, 0) / known.length) : null;
};
const found = (now: number | null, own: number | null, why?: Why): Measure => ({ now: now === null ? null : round(now), own, ...(now === null && why && { why }) });

const enterprise = (cap: number | null, b: { debt: number | null; cash: number | null }) => (cap === null || b.debt === null ? null : cap + b.debt - (b.cash ?? 0));
/** Yahoo sometimes misses most of it (CME), which shows when it is less than the net profit. */
const ebitda = (b: { income: number | null; ebitda: number | null }) => (b.ebitda !== null && b.income !== null && b.income > 0 && b.ebitda < b.income ? null : b.ebitda);
const percent = (n: number | null) => n && n * 100;

function growth({ eps, earnings, date }: MeasureInput): Measure {
  const at = earnings.findLast(t => t.known <= date);
  if (eps === null || !at) return missing();
  const before = (years: number) => earnings.find(t => Math.abs(daysBetween(t.end, addYears(at.end, -years))) <= SLACK)?.eps;
  if (eps <= 0) return missing("loss");
  const last = before(1), first = before(5);
  const own = first !== undefined && first > 0 ? round(((eps / first) ** (1 / 5) - 1) * 100) : null;
  if (last === undefined) return { now: null, own };
  return last > 0 ? found((eps / last - 1) * 100, own) : { now: null, own, why: "before" };
}

export function measure(input: MeasureInput): Measures {
  const { books, cap, price, date, months, industry } = input;
  const fresh = <T extends { end: string }>(b: T | null | undefined) => (b && daysBetween(b.end, date) <= TOO_OLD ? b : null);
  const ttm = fresh(books?.ttm), sheet = fresh(books?.sheet), years = books?.years ?? [];
  /** What the company was worth at the end of a fiscal year: today's value, scaled by share price and share count. */
  const capAt = (y: Books["years"][number]) => {
    const close = months.findLast(m => m.date <= addDays(y.end, 7) && m.date >= addDays(y.end, -35))?.close;
    return cap === null || !close || !y.shares || !sheet?.shares ? null : cap * (close / price) * (y.shares / sheet.shares);
  };
  /** Net profit from the filed earnings per share, so that it agrees with the P/E. */
  const profit = (eps: number | null | undefined, shares: number | null) => (eps == null || cap === null || !shares || !sheet?.shares ? null : eps * (cap / price) * (shares / sheet.shares));
  const profitAt = (y: Books["years"][number]) => profit(input.earnings.find(t => Math.abs(daysBetween(t.end, y.end)) <= SLACK)?.eps, y.shares);
  const operating = ttm && ebitda(ttm);
  const lender = LENDERS.test(industry), equity = sheet?.equity ?? null, why = equity !== null && equity <= 0 ? "equity" : undefined;
  return {
    ev: lender ? missing("lender") : found(
      sheet && over(enterprise(cap, sheet), operating),
      average(years.map(y => over(enterprise(capAt(y), y), ebitda(y)))),
      operating !== null && operating <= 0 ? "loss" : undefined,
    ),
    fcf: lender ? missing("lender") : found(ttm && percent(over(ttm.fcf, cap)), average(years.map(y => percent(over(y.fcf, capAt(y)))))),
    growth: growth(input),
    roe: found(sheet && percent(over(profit(input.eps, sheet.shares), equity)), average(years.map(y => percent(over(profitAt(y), y.equity)))), why),
    debt: lender ? missing("lender") : found(sheet && over(sheet.debt, equity), average(years.map(y => over(y.debt, y.equity))), why),
  };
}
