import type { Prices } from "../types";

interface Chart {
  chart: {
    result: {
      meta: { regularMarketPrice: number; regularMarketTime: number };
      timestamp?: number[];
      events?: { splits?: Record<string, { date: number; numerator: number; denominator: number }> };
      indicators: { quote: { close?: (number | null)[] }[] };
    }[] | null;
  };
}

export const chartUrl = (ticker: string, range: string, interval: string) =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker.replace(".", "-"))}?range=${range}&interval=${interval}&events=split`;

const newYork = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const day = (seconds: number) => newYork.format(seconds * 1000);
const monthEnd = (iso: string) => new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).toISOString().slice(0, 10);

export function parsePrices(monthly: unknown, daily: unknown): Prices {
  const m = (monthly as Chart).chart?.result?.[0], d = (daily as Chart).chart?.result?.[0];
  if (!m || !d || !(d.meta.regularMarketPrice > 0)) throw new Error("no prices in the answer");
  const date = day(d.meta.regularMarketTime);
  const closes = m.indicators.quote[0]?.close ?? [];
  const months = (m.timestamp ?? []).flatMap((t, i) => {
    const close = closes[i], on = day(t);
    return close == null || on.slice(0, 7) >= date.slice(0, 7) ? [] : [{ date: monthEnd(on), close: Number(close.toFixed(4)) }];
  });
  const days = (d.indicators.quote[0]?.close ?? []).filter(c => c != null).slice(-200);
  return {
    price: d.meta.regularMarketPrice,
    date,
    sma200: days.length === 200 ? days.reduce((a, b) => a + b, 0) / 200 : null,
    months,
    splits: Object.values(m.events?.splits ?? {}).map(s => ({ date: day(s.date), ratio: s.numerator / s.denominator })).sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}
