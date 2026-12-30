#!/usr/bin/env node
// Starts the Playwright MCP server for the plugin (.mcp.json runs this file). It exists so the plugin config needs no `${HOME}`
// (unset on Windows) and no PATH assumptions: paths come from lib/home.mjs.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { constants } from "node:os";
import { ensureSavedLogin, readConfig, savedLoginFile } from "../config.mjs";
import { runsDir } from "../home.mjs";
import { isMain } from "../is-main.mjs";
import { npxName } from "../platform.mjs";

export const PLAYWRIGHT_PACKAGE = "@playwright/mcp@0.0.86"; // also what ensure-ffmpeg installs the matching ffmpeg for

// The saved login the settings name (preflight checks the same file), else the default one.
export function storageStateFile() {
  try { return savedLoginFile(readConfig()); } catch { return savedLoginFile(null); }
}

export const launchArgs = (state = storageStateFile()) => [
  "-y", PLAYWRIGHT_PACKAGE,
  "--caps=network,storage", "--codegen", "none", "--console-level", "warning",
  "--browser", "chrome", "--isolated", "--viewport-size", "1440x900",
  "--storage-state", state,
  "--output-dir", runsDir(),
];

if (isMain(import.meta.url)) {
  const state = storageStateFile();
  try { // Playwright fails its first browser call on a missing saved-login file: start from an empty one, like setup does
    mkdirSync(runsDir(), { recursive: true });
    ensureSavedLogin(state);
  } catch (e) { console.error(`runit: could not prepare the data folder (${e.message})`); }
  // The server must never outlive Claude, because its Chrome would stay open on the user's screen. So: the whole chain runs in its
  // own process group (npx does not always pass a signal on to the server under it), a signal stops the group, and so does Claude
  // going away without one (a crash or a force quit closes our stdin, which Claude owns).
  const group = process.platform !== "win32";
  const child = spawn(process.env.RUNIT_NPX || npxName(), launchArgs(state), { stdio: ["pipe", "inherit", "inherit"], detached: group });
  const stop = (sig) => { try { group ? process.kill(-child.pid, sig) : child.kill(sig); } catch { /* already gone */ } };
  let leaving = false;
  const leave = (sig) => { // ask nicely, so the server closes its browser itself; force it after a few seconds
    if (leaving) return;
    leaving = true; stop(sig);
    setTimeout(() => { stop("SIGKILL"); process.exit(1); }, 5000).unref();
  };
  process.stdin.pipe(child.stdin);
  process.stdin.on("end", () => leave("SIGTERM"));
  process.stdin.on("close", () => leave("SIGTERM"));
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => leave(sig));
  process.on("exit", () => stop("SIGKILL")); // whatever is left when we go
  child.on("error", (e) => { console.error(`runit: could not start the Playwright MCP (${e.message}). Is Node's npx on PATH?`); process.exit(1); });
  child.on("close", (code, signal) => process.exit(signal ? 128 + (constants.signals[signal] ?? 1) : (code ?? 0)));
}
