// The installed plugin's manifest (.claude-plugin/plugin.json) and the one way runit compares versions: the dashboard's stale-server
// check, the update notice, doctor's minimum versions and a cassette's next version.
import { readFileSync } from "node:fs";
import { httpsUrl } from "./url.mjs";

const PLUGIN_JSON = new URL("../.claude-plugin/plugin.json", import.meta.url);

// { version, repository }: the repository is an https link or null.
export function manifest() {
  const m = JSON.parse(readFileSync(PLUGIN_JSON, "utf8"));
  return { version: m.version, repository: httpsUrl(m.repository) };
}
export const pluginVersion = () => manifest().version;

// 1 if a is newer than b, -1 if older, 0 if equal; compares dotted numbers (a missing part counts as 0).
export function compareVersions(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  return 0;
}

// A release version: x.y.z, numbers only.
export const isVersion = (v) => typeof v === "string" && /^\d+\.\d+\.\d+$/.test(v);
// Is a newer than b? Only two release versions compare; anything else is never newer.
export const newer = (a, b) => isVersion(a) && isVersion(b) && compareVersions(a, b) > 0;
