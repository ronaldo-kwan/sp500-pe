import predecessors from "./predecessors.json";
import { addYears } from "../calc/dates";
import type { Company, EarningsFile } from "../types";
import type { Sources } from "./run";
import { booksUrl, needsBooks, parseBooks } from "./books";
import { COMPANIES_URL, parseCompanies } from "./companies";
import { fundamentalsUrl, mergeRecent, parseFundamentals } from "./fundamentals";
import { type FilingPage, indexUrl, instanceUrl, joinFacts, listFilings, pageUrl, parseInstance, type Submissions, submissionsUrl } from "./filings";
import { client } from "./http";
import { extractEarnings, factsUrl, hasGap, isBehind, isDue } from "./sec";
import { chartUrl, parsePrices } from "./yahoo";

/** Requests per second stay well under the SEC's limit of 10, and gentle on Yahoo. */
const SEC_GAP = 150, YAHOO_GAP = 220;
/** Both sources state Berkshire in A shares, each worth 1,500 of the B shares in the index. */
const PER_UNIT: Record<string, number> = { "BRK.B": 1500 };

/** The first year companies had to file figures as data. */
const DATA_SINCE = "2009-06-01";

type Get = (url: string) => Promise<string>;

/** Reads the reports that the feed left out and that were not read before. */
async function readReports(sec: Get, c: Company, covered: Set<string>, everything: boolean, stored: EarningsFile | null, log: (s: string) => void): Promise<Pick<EarningsFile, "direct" | "read">> {
  const read = [...(stored?.read ?? [])], found = [stored?.direct ?? []];
  const all = JSON.parse(await sec(submissionsUrl(c.cik))) as Submissions;
  const pages = [all.filings.recent];
  // Banks file so much that their list has dozens of pages, so older ones are only opened when old figures are missing.
  if (everything) for (const f of all.filings.files) if (f.filingTo >= DATA_SINCE) pages.push(JSON.parse(await sec(pageUrl(f.name))) as FilingPage);
  for (const f of listFilings(pages, DATA_SINCE)) {
    if (covered.has(f.accn) || read.includes(f.accn)) continue;
    try {
      const files = f.inline ? [] : (JSON.parse(await sec(indexUrl(c.cik, f))) as { directory: { item: { name: string }[] } }).directory.item.map(i => i.name);
      const url = instanceUrl(c.cik, f, files);
      if (url) found.push(parseInstance(await sec(url), f.filed, c.ticker));
      read.push(f.accn);
    } catch (e) {
      log(`${c.ticker}: stopped reading reports at ${f.filed} (${e instanceof Error ? e.message : e})`);
      break; // what was read so far is kept, the rest is tried again next time
    }
  }
  return { direct: joinFacts(...found), read };
}
export function liveSources(today: string, sec: Get = client(SEC_GAP), yahoo: Get = client(YAHOO_GAP), canRead = !!process.env.SEC_USER_AGENT, log: (s: string) => void = console.log): Sources {
  /** Adds the company's other figures where they are missing or behind. The earnings stand on their own without them. */
  async function withBooks(file: EarningsFile): Promise<EarningsFile> {
    if (!needsBooks(file)) return file;
    try {
      const books = parseBooks(JSON.parse(await yahoo(booksUrl(file.ticker, today))));
      return Bun.deepEquals(books, file.books) ? file : { ...file, books: books ?? file.books ?? null };
    } catch (e) {
      log(`${file.ticker}: no cash flow and debt figures (${e instanceof Error ? e.message : e})`);
      return file;
    }
  }
  return {
    companies: async () => parseCompanies(await sec(COMPANIES_URL)),
    async earnings(c, stored) {
      const ciks = [c.cik, ...((predecessors as Record<string, number[]>)[c.ticker] ?? [])];
      if (stored && !isDue(stored, ciks, today)) return withBooks(stored);
      const all = [];
      for (const cik of ciks) all.push(JSON.parse(await sec(factsUrl(cik))));
      const unit = PER_UNIT[c.ticker] ?? 1;
      const { covered, ...feed } = extractEarnings(all, today);
      const file: EarningsFile = { ticker: c.ticker, ciks, fetched: today, ...feed, direct: stored?.direct ?? [], read: stored?.read ?? [], recent: stored?.recent ?? [], ...(stored?.books !== undefined && { books: stored.books }) };
      if (unit !== 1) file.eps = file.eps.map(f => ({ ...f, values: f.values.map(([on, v]) => [on, v / unit]) }));
      const gap = hasGap(file.eps, today), stale = isBehind(feed, today);
      if (canRead && (gap || stale)) {
        const last = file.eps.at(-1)?.end ?? "";
        try {
          Object.assign(file, await readReports(sec, c, covered, gap || last < addYears(today, -1), stored, log));
        } catch (e) {
          log(`${c.ticker}: could not read its reports (${e instanceof Error ? e.message : e})`);
        }
      }
      const filed = joinFacts(file.eps, file.direct);
      if (isBehind({ eps: filed, shares: feed.shares }, today)) {
        const yahooSays = parseFundamentals(JSON.parse(await yahoo(fundamentalsUrl(c.ticker, today))), today, unit);
        file.recent = mergeRecent(filed, file.recent, yahooSays.recent);
        file.shares = yahooSays.shares ?? file.shares;
      }
      if (!isBehind({ eps: filed, shares: file.shares }, today)) file.recent = [];
      return withBooks(file);
    },
    async prices(c) {
      const monthly = await yahoo(chartUrl(c.ticker, "16y", "1mo"));
      return parsePrices(JSON.parse(monthly), JSON.parse(await yahoo(chartUrl(c.ticker, "1y", "1d"))));
    },
  };
}
