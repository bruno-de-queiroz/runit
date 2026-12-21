// Is a newer runit released? The only network use is `git ls-remote --tags` (git is the one outside program runit calls),
// started by `doctor` when the answer is older than a day. Nothing here runs in a hook: the SessionStart hook only reads the saved
// answer (readNotice). Opt out with RUNIT_NO_UPDATE_CHECK=1. A failed check (offline, private repo, no git) is not an error: unknown.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { run } from "./exec.mjs";
import { updateFile } from "./home.mjs";
import { httpsUrl } from "./url.mjs";

const PLUGIN_JSON = new URL("../.claude-plugin/plugin.json", import.meta.url);
// A check never asks the person anything: no git prompt, no credential-manager window, no ssh password.
export const GIT_QUIET = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "true", GCM_INTERACTIVE: "never", GIT_SSH_COMMAND: "ssh -o BatchMode=yes" };
const DAY = 24 * 60 * 60 * 1000;
const parse = (v) => (/^\d+\.\d+\.\d+$/.test(v ?? "") ? v.split(".").map(Number) : null);
export const newer = (a, b) => { const x = parse(a), y = parse(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

export function manifest() {
  const m = JSON.parse(readFileSync(PLUGIN_JSON, "utf8"));
  return { version: m.version, repository: httpsUrl(m.repository) };
}

// The highest vX.Y.Z tag in `git ls-remote --tags --refs` output, or null.
export function latestTag(stdout) {
  let best = null;
  for (const l of String(stdout).split("\n")) {
    const v = l.match(/\trefs\/tags\/v(\d+\.\d+\.\d+)$/)?.[1];
    if (v && (!best || newer(v, best))) best = v;
  }
  return best;
}

export function readCache(file = updateFile()) {
  try {
    const c = JSON.parse(readFileSync(file, "utf8"));
    return typeof c?.checkedAt === "string" && Number.isFinite(Date.parse(c.checkedAt)) && (c.latest === null || parse(c.latest)) ? c : null;
  } catch { return null; }
}

const save = (file, c) => { mkdirSync(dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(c) + "\n"); renameSync(tmp, file); };

// { installed, latest|null, checkedAt }. Asks git only when the saved answer is older than a day (or `force`); a failed ask is saved
// too (latest null), so an offline or private setup tries once a day, not on every command. `ask` is replaced in tests.
export async function updateStatus({ file = updateFile(), now = Date.now(), force = false, info = manifest(), ask = (url) => run("git", ["ls-remote", "--tags", "--refs", url], { timeoutMs: 8000, env: GIT_QUIET }).then((r) => r.stdout) } = {}) {
  if (process.env.RUNIT_NO_UPDATE_CHECK) return null;
  const cached = readCache(file);
  if (cached && !force && now - Date.parse(cached.checkedAt) < DAY && now >= Date.parse(cached.checkedAt)) return { installed: info.version, latest: cached.latest, checkedAt: cached.checkedAt };
  let latest = null;
  if (info.repository) { try { latest = latestTag(await ask(info.repository)); } catch { /* unknown */ } }
  const c = { checkedAt: new Date(now).toISOString(), latest };
  try { save(file, c); } catch { /* a read-only data folder only costs the next ask */ }
  return { installed: info.version, ...c };
}

// The one line the session start prints, from the saved answer only. Never asks anyone.
export function readNotice({ file = updateFile(), info = manifest() } = {}) {
  if (process.env.RUNIT_NO_UPDATE_CHECK) return null;
  const c = readCache(file);
  return c && c.latest && newer(c.latest, info.version) ? `runit ${c.latest} is available (installed ${info.version}). Update it from the plugin manager (/plugin).` : null;
}
