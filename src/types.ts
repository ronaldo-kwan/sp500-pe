/** One reported figure for one period, with every distinct value the company has filed for it. */
export interface Fact {
  start: string;
  end: string;
  /** [filing date, value], oldest first, listing only the filings where the value changed. */
  values: [string, number][];
  /** The most recent filing that repeated the newest value. */
  lastFiled: string;
}

/** What data/earnings/<TICKER>.json holds. */
export interface EarningsFile {
  ticker: string;
  ciks: number[];
  fetched: string;
  /** Diluted earnings per share, from the SEC's summary feed. */
  eps: Fact[];
  /** The same, read from the company's own reports where the feed falls short, and which reports those were. */
  direct: Fact[];
  read: string[];
  /** Figures from Yahoo for periods that neither covers. */
  recent: Fact[];
  /** Diluted share count, newest first filing wins. */
  shares: { filed: string; count: number } | null;
}

/** A Yahoo "split": a share worth 1 before the date is worth 1/ratio after it. */
export interface Split { date: string; ratio: number }

export interface Prices {
  price: number;
  date: string;
  sma200: number | null;
  /** Split-adjusted closes, one per finished month, dated the month's last day. */
  months: { date: string; close: number }[];
  splits: Split[];
}

export interface Company { ticker: string; name: string; sector: string; cik: number }

export interface WindowStat { avg: number; dev: number }

export interface Row {
  ticker: string;
  name: string;
  sector: string;
  cik: number;
  price: number;
  date: string;
  /** Null when the company lost money over the last 12 months, or no earnings were found. */
  pe: number | null;
  eps: number | null;
  cap: number | null;
  /** Percent above or below the 200 day average. */
  sma: number | null;
  /** 5, 10 and 15 years. */
  windows: [WindowStat | null, WindowStat | null, WindowStat | null];
}

export interface Latest {
  updated: string;
  sectors: Record<string, number | null>;
  rows: Row[];
}

/** Monthly P/Es from a first month (YYYY-MM) on: null when unknown, 0 for a loss. */
export interface History { from: string; pe: (number | null)[] }
/** By ticker. */
export type Histories = Record<string, History>;
