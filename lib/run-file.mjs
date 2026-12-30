// What the scripts and the dashboard share about a run's files: the verdicts a criterion can have, the run file's name
// (<run-id>-run.json), which run of a folder owns a file named after it, and the parameters a run recorded.
import { NAME } from "./url.mjs";

export const STATUSES = ["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"];
// The same verdicts from the worst to the best: how a run ended is the first one any of its criteria has.
export const WORST_FIRST = ["FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN", "PASS"];
// { PASS: n, FAIL: n, ... } over the given criteria, every verdict listed.
export const countsOf = (acs) => Object.fromEntries(STATUSES.map((s) => [s, acs.filter((a) => a?.status === s).length]));

const RUN_FILE = "-run.json";
// "<run-id>-run.json" -> the run id; null for any other name.
export const runIdOf = (name) => (typeof name === "string" && name.endsWith(RUN_FILE) && name.length > RUN_FILE.length && NAME.test(name) ? name.slice(0, -RUN_FILE.length) : null);

// The run a file or folder named after a run belongs to: the longest of `ids` it is named after (<id>, <id>-..., <id>.ext),
// because run ids can be prefixes of each other ("R-1" and "R-1-teamb"). undefined when none fits.
export const ownerOf = (name, ids) => ids.filter((id) => name === id || name.startsWith(`${id}-`) || name.startsWith(`${id}.`)).sort((a, b) => b.length - a.length)[0];

// What a run's cassette asked for, as `env.params: [{ label, value }]`. Anything that is not a pair of texts is left out, so one malformed run cannot break the list.
export const paramsOf = (env) => (Array.isArray(env?.params) ? env.params.filter((x) => typeof x?.label === "string" && typeof x?.value === "string") : []);
