// Where runit keeps the runner's data on this machine. One owner for every path under the data folder.
// RUNIT_HOME overrides the folder and is for tests only. Every default is computed per call, so setting it late still works.
import { homedir } from "node:os";
import { join } from "node:path";

export const DATA_DIRNAME = ".runit";

export const dataDir = (env = process.env, home = homedir()) => env.RUNIT_HOME || join(home, DATA_DIRNAME);
const under = (...parts) => join(dataDir(), ...parts);
// One folder per ticket key, holding its run files, clips, screenshots, summaries and publish markers.
export const mirrorDir = () => under("tickets");
// Empty folders handed to the agent to fetch a remote copy into, before `import` reads them.
export const stageRoot = () => under("import");
export const runsDir = () => under("runs");
export const graphDir = () => under("graph");
export const configFile = () => under("config.json");
// Cassettes: the runner's own (recorded here), the registered sources' clones, and the list of registered sources.
export const userCassettesDir = () => under("cassettes");
export const sourcesDir = () => under("sources");
export const sourcesFile = () => under("sources.json");
export const activeFile = () => under("active-run.json");
// Which dashboard server this machine runs (pid, port, version), written by the server so the dashboard command only stops its own.
export const ffmpegFailedFile = () => under("state", "ffmpeg-failed.json");
export const updateFile = () => under("state", "update.json");
export const dashboardFile = () => under("state", "dashboard.json");
// The saved-login default as written INTO config.json: "~"-relative, so the file survives a moved home folder.
export const defaultState = () => tilde(join(dataDir(), "state", "default.json"));

// "~/x" -> absolute (a leading "~" only, never "~user"); anything else is returned as is.
export const expand = (p, home = homedir()) => (p === "~" || /^~[\\/]/.test(p) ? join(home, p.slice(1)) : p);
// The reverse, for showing a path to a person.
export const tilde = (p, home = homedir()) => (p && (p === home || p.startsWith(home + "/") || p.startsWith(home + "\\")) ? "~" + p.slice(home.length) : p);
