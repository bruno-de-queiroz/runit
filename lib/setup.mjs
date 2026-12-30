// What `setup` and `doctor --fix` do: choices are written to config.json (and only there), local folders and files are created,
// the video recorder is installed. runit stores no credentials; sign-in belongs to the agent.
import { acquire } from "./lock.mjs";
import { existsSync, mkdirSync } from "node:fs";
import { defaults, ensureSavedLogin, normalize, readConfig, readRawConfig, savedLoginFile, validTool, writeConfig } from "./config.mjs";
import { configFile, expand, mirrorDir, runsDir } from "./home.mjs";
import { run } from "./exec.mjs";
import { PLAYWRIGHT_PACKAGE } from "./mcp/playwright.mjs";
import { ffmpegFound, npxName } from "./platform.mjs";
import { httpsUrl } from "./url.mjs";

export function toHost(input) {
  const s = String(input ?? "").trim();
  try {
    return new URL(s.includes("://") ? s : `https://${s}`).hostname || null;
  } catch {
    return null;
  }
}

// "local", or the https link of the remote folder the agent publishes to -> the storage setting. Anything else is refused and never stored.
export function storageFrom(value) {
  const v = String(value ?? "").trim();
  if (v === "local") return { kind: "local" };
  if (httpsUrl(v)) return { kind: "remote", url: v };
  throw new Error(`"${v}" is not "local" or an https link to the folder the evidence goes to; nothing was saved`);
}

// "mcp:<server name>" or "cli:<command>" -> { kind, name }: the tool the agent uses to reach the storage or the ticket system.
// Only the name is kept, never a credential. Anything else is refused.
export function toolFrom(value) {
  const m = String(value ?? "").trim().match(/^(mcp|cli):(.*)$/);
  if (!m || !validTool({ kind: m[1], name: m[2] })) throw new Error(`"${String(value ?? "").trim()}" is not "mcp:<server name>" or "cli:<command>" (letters, digits, "_", ".", "-", ":"); nothing was saved`);
  return { kind: m[1], name: m[2] };
}

// "none", or the https address of the ticket system -> the ticketing setting. Anything else is refused and never stored.
export function ticketingFrom(value) {
  const v = String(value ?? "").trim();
  if (v === "none") return { kind: "none" };
  if (httpsUrl(v)) return { kind: "remote", url: v };
  throw new Error(`"${v}" is not "none" or an https address of the ticket system, like https://tickets.example.com; nothing was saved`);
}

// The settings to change: the file's, or the defaults when there is none. Throws, naming the file, when it is there and unusable, unless
// the wrong value is one of `replacing` (the keys the runner is answering right now): that value is dropped so the new answer replaces it.
export function settingsToChange(configPath = configFile(), replacing = []) {
  const path = expand(configPath);
  try { return readConfig(path) ?? defaults(); } catch (e) {
    if (!replacing.length) throw e;
    const raw = readRawConfig(path);
    for (const k of replacing) delete raw[k];
    try { return normalize(raw); } catch { throw e; }
  }
}

// Creates what a run needs on this machine, without choosing anything for the runner: the data folders, a settings file when there
// is none (no storage or ticketing platform in it), and an empty saved-login file. Never replaces an existing file.
// `replacing`: settings keys the runner is answering right now; a wrong value in one of them does not stop the new answer from replacing it.
export function ensureLocal(configPath = configFile(), { replacing = [] } = {}) {
  const path = expand(configPath), made = [];
  for (const d of [runsDir(), mirrorDir()]) if (!existsSync(d)) { mkdirSync(d, { recursive: true }); made.push(d); }
  const config = settingsToChange(path, replacing); // throws, and so writes nothing, when the file is there and unusable
  if (!existsSync(path)) { writeConfig(config, path); made.push(path); }
  const state = savedLoginFile(config);
  if (ensureSavedLogin(state)) made.push(state);
  return { config, made };
}

// Installs the ffmpeg build the Playwright MCP records with (the pinned package, so the revision matches). Safe to repeat. A second
// install at the same time does not wait (the session hook may be running it already): it says so and the caller carries on.
export async function installFfmpeg({ timeoutMs = 10 * 60_000, waitMs = 0 } = {}) {
  if (ffmpegFound()) return false;
  const release = await acquire("ffmpeg", { waitMs });
  if (!release) throw new Error("the video recorder is already being installed in the background; wait a minute, then run /runit:doctor");
  try {
    if (ffmpegFound()) return false;
    await run(npxName(), ["-y", "-p", PLAYWRIGHT_PACKAGE, "playwright", "install", "ffmpeg"], { timeoutMs });
    return true;
  } finally { release(); }
}
