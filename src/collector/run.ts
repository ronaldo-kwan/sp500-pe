import type { Company, EarningsFile, Histories, History, Latest, Prices, Row } from "../types";
import { epsAt, trailingEps } from "../calc/earnings";
import { packHistory } from "../calc/history";
import { measure } from "../calc/measures";
import { monthlyPe, windowStat, YEARS } from "../calc/rating";
import { sectorPes } from "../calc/sector";
import { adjustShares, classifySplits } from "../calc/splits";
import { joinFacts } from "./filings";

export interface Sources {
  companies(): Promise<Company[]>;
  /** Returns the stored file untouched when no new report is due. */
  earnings(c: Company, stored: EarningsFile | null): Promise<EarningsFile>;
  prices(c: Company): Promise<Prices>;
}

export interface Store {
  readEarnings(ticker: string): EarningsFile | null;
  writeEarnings(f: EarningsFile): void;
  readLatest(): Latest | null;
  writeLatest(l: Latest): void;
  readHistory(): Histories;
  writeHistory(h: Histories): void;
}

const AT_ONCE = 8;
const MAX_FAILED = 0.1;
const round = (n: number, digits: number) => Number(n.toFixed(digits));

export function buildRow(c: Company, e: EarningsFile, p: Prices): { row: Row; history: History } {
  const filed = joinFacts(e.eps, e.direct);
  const splits = classifySplits(p.splits, filed);
  const earnings = trailingEps([...filed, ...e.recent], splits);
  const eps = epsAt(earnings, p.date);
  const pe = eps !== null && eps > 0 ? p.price / eps : null;
  const past = monthlyPe(p.months, earnings);
  const history = [...past, ...(eps === null ? [] : [{ date: p.date, pe }])];
  const stat = (years: number) => {
    const w = windowStat(history, years, p.date);
    return w && { avg: round(w.avg, 3), dev: round(w.dev, 4) };
  };
  const cap = e.shares && Math.round(adjustShares(e.shares.count, e.shares.filed, splits) * p.price);
  const row = {
    ...c,
    price: p.price,
    date: p.date,
    pe: pe && round(pe, 2),
    eps: eps === null ? null : round(eps, 3),
    cap,
    sma: p.sma200 && round((p.price / p.sma200 - 1) * 100, 2),
    windows: [stat(YEARS[0]), stat(YEARS[1]), stat(YEARS[2])] as Row["windows"],
    measures: measure({ industry: c.industry, books: e.books ?? null, cap, price: p.price, date: p.date, months: p.months, eps, earnings }),
  };
  return { row, history: packHistory(past, p.date) };
}

export async function collect(sources: Sources, store: Store, today: string, log: (s: string) => void): Promise<{ rows: number; failed: string[] }> {
  const companies = await sources.companies();
  const before = new Map(store.readLatest()?.rows.map(r => [r.ticker, r]));
  const oldHistory = store.readHistory();
  const rows = new Map<string, Row>();
  const histories = new Map<string, History>();
  const failed: string[] = [];
  const queue = companies.values();
  let done = 0;

  async function worker() {
    for (const c of queue) {
      try {
        const stored = store.readEarnings(c.ticker);
        const [earnings, prices] = await Promise.all([
          sources.earnings(c, stored).catch(e => {
            if (!stored) throw e;
            log(`${c.ticker}: kept stored earnings (${e instanceof Error ? e.message : e})`);
            return stored;
          }),
          sources.prices(c),
        ]);
        if (earnings !== stored) store.writeEarnings(earnings);
        const { row, history } = buildRow(c, earnings, prices);
        rows.set(c.ticker, row);
        histories.set(c.ticker, history);
      } catch (e) {
        failed.push(`${c.ticker}: ${e instanceof Error ? e.message : e}`);
        const old = before.get(c.ticker);
        if (old) rows.set(c.ticker, { ...old, ...c });
        const past = oldHistory[c.ticker];
        if (past) histories.set(c.ticker, past);
      }
      if (++done % 50 === 0) log(`${done} of ${companies.length}`);
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker));

  if (failed.length > companies.length * MAX_FAILED) {
    throw new Error(`${failed.length} of ${companies.length} companies failed, so nothing was saved. First: ${failed.slice(0, 5).join(", ")}`);
  }
  const list = companies.flatMap(c => rows.get(c.ticker) ?? []);
  const sectors = Object.fromEntries(Object.entries(sectorPes(list)).map(([s, pe]) => [s, pe && round(pe, 2)]));
  store.writeLatest({ updated: list.map(r => r.date).sort().at(-1) ?? today, sectors, rows: list });
  store.writeHistory(Object.fromEntries(list.flatMap(r => { const h = histories.get(r.ticker); return h ? [[r.ticker, h]] : []; })));
  return { rows: list.length, failed };
}
