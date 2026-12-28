// The checks behind `doctor`, `setup`'s report and `play` step 0. Only what belongs to runit itself: Node, the browser and video
// recorder the Playwright MCP needs, git, the settings. The agent's own tools (storage and ticket connectors) are the agent's to
// check and vary per runner, so doctor never looks at them. Statuses: ok, warn, fail, info.
// Essential (fail): Node, Chrome, ffmpeg, settings, a storage and a ticketing choice. git is a warn: only cassette sources need it.
// Each problem carries a plain-language fix the agent can relay.
import { readFileSync } from "node:fs";
import { listCassettes, matchCassette } from "./cassette.mjs";
import { readConfig } from "./config.mjs";
import { configFile, expand } from "./home.mjs";
import { run } from "./exec.mjs";
import { updateStatus } from "./update.mjs";
import { hostMatches, hostOf } from "./glob.mjs";
import { readSources } from "./sources.mjs";
import { chromeFound, ffmpegFound, which } from "./platform.mjs";

export const MIN_NODE = "22.18"; // the dashboard runs TypeScript directly (type stripping), which needs this version; package.json says the same
export const MIN_CLAUDE_CODE = "2.1.345"; // the version the exec-form hooks and ${CLAUDE_PLUGIN_ROOT} in commands were checked on

export function hostAllowed(url, allowedHosts) {
  const host = hostOf(url);
  return !!host && allowedHosts.some((rule) => hostMatches(rule, host));
}

// 1 if a is newer than b, -1 if older, 0 if equal; compares dotted numbers.
export function compareVersions(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) ? 1 : -1;
  return 0;
}

// What this machine has. Tests replace any of these.
export const realProbe = {
  platform: process.platform,
  nodeVersion: process.versions.node,
  chrome: () => chromeFound(),
  ffmpeg: () => ffmpegFound(),
  which: (name) => which(name),
  cassettes: () => ({ cassettes: listCassettes(), sources: readSources() }),
  update: () => updateStatus(),
  async claudeVersion() {
    const bin = which("claude");
    if (!bin) return null;
    try { return (await run(bin, ["--version"], { timeoutMs: 8000 })).stdout.match(/\d+\.\d+\.\d+/)?.[0] ?? null; } catch { return null; }
  },
};

// env: the environment URL to be tested (adds the allowed-host check); dryRun without env checks no browser, login or storage.
export async function runChecks({ env, dryRun = false, configPath = configFile(), probe = {} } = {}) {
  const p = { ...realProbe, ...probe };
  const out = [];
  const add = (status, name, detail = "", fix = "") => out.push({ status, name, detail, fix });
  const need = (ok, name, detail, fix) => add(ok ? "ok" : "fail", name, detail, ok ? "" : fix);
  const browser = !dryRun || !!env;

  if (p.platform === "win32") add("fail", "Operating system", "Windows", "Native Windows is not supported yet. Use WSL2 (Claude Code inside WSL), macOS or Linux.");
  need(compareVersions(p.nodeVersion, MIN_NODE) >= 0, `Node.js ${MIN_NODE} or newer`, p.nodeVersion, "Install the current LTS version of Node.js from nodejs.org, then restart this app.");
  const claude = await p.claudeVersion();
  if (claude === null) add("info", "Claude Code version", "not on PATH here (the desktop app, or not installed)", `runit needs Claude Code ${MIN_CLAUDE_CODE} or newer.`);
  else add(compareVersions(claude, MIN_CLAUDE_CODE) >= 0 ? "ok" : "warn", "Claude Code version", claude, `Update Claude Code: runit needs ${MIN_CLAUDE_CODE} or newer for its hooks.`);
  if (browser) {
    need(p.chrome(), "Google Chrome installed", "", "Install Google Chrome from google.com/chrome, then restart this app.");
    need(p.ffmpeg(), "Video recorder (ffmpeg for Playwright)", "", "Run /runit:setup: it installs the video recorder, one time (a session may already be installing it in the background: wait a minute and run /runit:doctor again). Without it no clips can be recorded and testing stops.");
  }

  let cas0 = { cassettes: [] };
  try { cas0 = p.cassettes(); } catch { /* reported below as its own check */ }
  let config = null, parseError = "";
  try { config = readConfig(configPath); } catch (e) { parseError = e.message; }
  need(!!config, "Settings found", parseError || configPath, parseError ? "Fix or delete that file, then run /runit:setup." : "Run /runit:setup: it asks where the evidence is stored and which ticketing platform is used.");

  if (config) {
    if (!dryRun) {
      const s = config.storage;
      need(!!s, "Storage chosen", s ? (s.kind === "local" ? "only on this machine" : s.url) : "",
        "Run /runit:setup and choose: only on this machine, or a link to the folder the evidence goes to. There is no default.");
    }
    need(!!config.ticketing, "Ticketing chosen", config.ticketing ? (config.ticketing.kind === "none" ? "none" : config.ticketing.url) : "", "Run /runit:setup and choose: no ticket system, or the address of yours. There is no default.");
    if (browser) {
      // The allowed host and the saved login matter for a run against an environment, not for setting up.
      if (env) {
        need(hostAllowed(env, config.allowedHosts ?? []), "Environment is on the allowed list", env,
          "Ask the runner to confirm this is a test environment (never production or real customer data), then run setup --add-host <url>.");
        const never = matchCassette(env, cas0.cassettes);
        need(never.kind !== "never", "Environment is not forbidden by a cassette", never.kind === "never" ? never.best.map((c) => c.name).join(", ") : "", "A cassette lists this host as one that must never be tested. Do not run against it.");
        const state = expand(config.storageState);
        let loggedIn = false;
        try { const s = JSON.parse(readFileSync(state, "utf8")); loggedIn = (s.cookies?.length ?? 0) + (s.origins?.length ?? 0) > 0; } catch { /* no usable file */ }
        need(loggedIn, "Saved login for the browser", state, "Open the browser, ask the runner to log in to the environment, then save the login with browser_storage_state (see SKILL.md, Setup).");
      }
    }
  }
  let cas = { cassettes: [], sources: [] }, casError = "";
  try { cas = cas0.sources ? cas0 : p.cassettes(); } catch (e) { casError = e.message; }
  const gitSources = cas.sources.filter((x) => x.kind === "git").length;
  if (p.which("git")) add("ok", "git", "found");
  else if (gitSources) add("fail", "git", `${gitSources} cassette source(s) are git clones`, "Install git: cassette sources cannot be updated without it.");
  else add("warn", "git", "not found", "Only cassette sources need it. Install git to add or update them.");
  const bad = cas.cassettes.filter((c) => c.errors.length);
  if (casError) add("warn", "Cassettes", casError, "Fix or delete the file named, then run cassette list.");
  else if (!cas.cassettes.length) add("info", "Cassettes", "none yet", "Add a source (source add) or record one. Without a cassette, play runs in generic mode.");
  else add(bad.length ? "warn" : "ok", "Cassettes", `${cas.cassettes.length - bad.length} usable${bad.length ? `, ${bad.length} with problems: ${bad.map((c) => c.name).join(", ")}` : ""}`, "Run cassette validate to see each problem.");
  const upd = await p.update().catch(() => null);
  if (upd?.latest && compareVersions(upd.latest, upd.installed) > 0) add("warn", "runit is up to date", `${upd.installed}, ${upd.latest} is available`, "Update runit from the plugin manager (/plugin), then restart this app.");
  else if (upd) add(upd.latest ? "ok" : "info", "runit is up to date", upd.latest ? upd.installed : `${upd.installed}, could not look for a newer release`, "Only a check for a newer release failed (offline, or no access to the repository): nothing to fix.");
  add("info", "Credentials", "none stored", "runit saves no passwords or tokens: sign-in belongs to the agent. Only the browser's saved login is kept, under ~/.runit/state/.");
  return out;
}

export const failed = (results) => results.some((r) => r.status === "fail");

const LABEL = { ok: "ok  ", warn: "warn", fail: "FAIL", info: "info" };
export function render(results) {
  return results.flatMap((r) => [`${LABEL[r.status]} ${r.name}${r.detail ? ` (${r.detail})` : ""}`, ...(r.status !== "ok" && r.fix ? [`     ${r.status === "info" ? "note" : "fix"}: ${r.fix}`] : [])]).join("\n");
}
