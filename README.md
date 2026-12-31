<div align="center">

# S&P 500 P/E

**Is it cheap or expensive? Every S&P 500 company's P/E against its own history and its sector.**

![Bun](https://img.shields.io/badge/Bun-1.5-000?logo=bun)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<img src="./docs/images/table.jpg" alt="The top 20 companies by market cap, with ratings over 5, 10 and 15 years" width="880">

</div>

## What it shows

| Column | Meaning |
|---|---|
| P/E | Price divided by diluted earnings per share (GAAP) over the last 12 months. "-" means a loss. |
| P/E spread vs sector | The company's P/E minus its sector's (total value over total earnings of the sector's S&P 500 companies) |
| 5, 10, 15 years | Today's P/E against the company's own average |
| Margin vs SMA-200 | Price against its 200 trading day average |

Three tabs switch the year columns between a rating, the average P/E, and the distance from that average. Filters cover size (the top 20, 50, 100 or 200 by market cap), sector and rating. Search, filters and sorting are kept in the link, so any view can be shared.

### P/E over time

Click a company's name to see its monthly P/E over 5, 10 or 15 years, drawn over the same rating zones the table uses. Each chart has its own link.

<div align="center">
<img src="./docs/images/history.jpg" alt="Apple's P/E over 10 years, with its average and the Low, Under, Fair, Over and High zones" width="880">
</div>

### Good or bad

The same window labels six measures against the other S&P 500 companies in the sector:

| Measure | What it says | Better |
|---|---|---|
| P/E | Price against a year of earnings | Lower |
| EV/EBITDA | Value including debt against operating earnings | Lower |
| Free cash flow yield | Cash left over in a year, as a share of the price | Higher |
| Earnings growth | Earnings per share against a year ago | Higher |
| Return on equity | Profit on the owners' money | Higher |
| Debt to equity | Debt against the owners' money | Lower |

**Good** is the best third of the sector, **Bad** the worst third, **Average** the rest. A loss or a shrinking figure is always Bad. A high return on equity is not Good when debt is over 10 times equity. EV/EBITDA, cash flow and debt are left out for banks and insurers, where they say little.

### Ratings

| Rating | Distance from the average |
|---|---|
| Low | more than 2 standard deviations below |
| Under | 1 to 2 below |
| Fair | within 1 |
| Over | 1 to 2 above |
| High | more than 2 above |

The average uses one P/E per month and leaves out the highest and lowest 10% of months. A window shows "-" unless earnings are known for 90% of its months and at least 60% of them were profitable.

## How it works

```mermaid
flowchart LR
    A[GitHub Actions<br/>weekdays after the US close] --> B[SEC EDGAR<br/>earnings]
    A --> C[Yahoo Finance<br/>prices and splits]
    B --> D[data/latest.json]
    C --> D
    D --> E[Static page on GitHub Pages]
```

- Earnings are stored in `data/earnings/` and fetched again only when a new report is due. Prices are fetched on every run, which takes about 4 minutes.
- The SEC's data feed leaves out figures split by share class (Visa, Berkshire Hathaway, Hershey) and some recent reports. Those are read from the reports themselves.
- If one company fails, its last good row stays, with its old date. If more than 10% fail, nothing is saved and the run is marked as failed.

## Run it

Requires [Bun](https://bun.sh) (version pinned in [`.bun-version`](./.bun-version)).

```bash
bun install
bun test             # never touches the live services
bun run collect      # update data/ from the SEC and Yahoo
bun run build        # build the page into dist/
bun run serve        # preview at http://localhost:4174
```

## Put it online

1. Push the repository to GitHub.
2. Under **Settings, Pages**, set the source to **GitHub Actions**.
3. Under **Actions**, run the **daily** workflow once. After that it runs by itself and commits the new data.

### Contact for the SEC

The SEC only opens individual company reports to automated clients that name a contact. Set `SEC_USER_AGENT` to a name and an email address:

- **On GitHub:** as a repository **secret**, not a variable, because variables show up in public logs.
- **On your computer:** in a file called `.env.local`, which git ignores.

It is sent to the SEC only. Without it the daily update still works and keeps the history already saved in `data/`, but new reports that the SEC's data feed leaves out are not read.

## Known limits

- **Yahoo's data is unofficial.** It can change or block requests without notice.
- **Some companies have no rating.** They are too new to the market, or lost money in too many months for an average P/E to mean anything.
- **Yahoo fills in when a report can't be read.** There, earnings per share is net income over the average share count, which can differ from the reported figure by a few percent.
- **Cash flow, debt and EBITDA come from Yahoo**, which can lag a new report by some weeks. An EBITDA below the net profit is treated as a mistake and left out.
- **Mergers and spin-offs blur a P/E** for about a year, as old and new earnings are not like for like.
- **One-off gains and losses count.** These are GAAP figures, not adjusted ones.

## Project structure

```
src/calc/        12 month earnings, splits, ratings and sector P/E
src/collector/   company list, SEC and Yahoo clients, the daily run
site/            page template, styles and script
scripts/         site build, local preview, commit helper
data/            stored earnings, monthly P/E history and the latest table
```

## Credits

Earnings come from [SEC EDGAR](https://www.sec.gov/edgar), prices from Yahoo Finance, and the company list from [datasets/s-and-p-500-companies](https://github.com/datasets/s-and-p-500-companies). The rating method follows the one described by [worldperatio.com](https://worldperatio.com). Not affiliated with any of them, or with S&P. This is information, not investment advice.

The code is released under the [MIT License](LICENSE). The data belongs to its sources and is not covered by it.
