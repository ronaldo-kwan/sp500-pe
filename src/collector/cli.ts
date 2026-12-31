import { createStore } from "../store";
import { liveSources } from "./live";
import { collect } from "./run";

const today = new Date().toISOString().slice(0, 10);
const { rows, failed } = await collect(liveSources(today), createStore(process.cwd()), today, console.log);
console.log(`Saved ${rows} companies to data/latest.json`);
if (failed.length) console.log(`Kept the previous data for ${failed.length}: ${failed.join(", ")}`);
