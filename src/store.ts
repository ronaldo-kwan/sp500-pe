import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EarningsFile, Histories, Latest } from "./types";
import type { Store } from "./collector/run";

const read = <T>(path: string): T | null => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : null);
/** One item per line, so that a daily change is a small diff. */
const lines = (items: unknown[]) => `[\n${items.map(i => JSON.stringify(i)).join(",\n")}\n]`;

export function createStore(root: string): Store {
  const earnings = join(root, "data/earnings"), latest = join(root, "data/latest.json"), history = join(root, "data/history.json");
  mkdirSync(earnings, { recursive: true });
  return {
    readEarnings: t => read(join(earnings, `${t}.json`)),
    writeEarnings: ({ eps, direct, recent, ...rest }) => writeFileSync(join(earnings, `${rest.ticker}.json`), `${JSON.stringify(rest).slice(0, -1)},"eps":${lines(eps)},"direct":${lines(direct)},"recent":${lines(recent)}}\n`),
    readLatest: () => read(latest),
    writeLatest: ({ rows, ...rest }: Latest) => writeFileSync(latest, `${JSON.stringify(rest).slice(0, -1)},"rows":${lines(rows)}}\n`),
    readHistory: () => read<Histories>(history) ?? {},
    writeHistory: h => writeFileSync(history, `{\n${Object.entries(h).map(([t, v]) => `${JSON.stringify(t)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`),
  };
}
