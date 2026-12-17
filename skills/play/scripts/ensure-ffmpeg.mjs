#!/usr/bin/env node
// Installs the ffmpeg build Playwright needs for video clips, once. Run by the plugin's SessionStart hook, so it is part of
// installing the plugin. The hook itself never waits: it starts the install in a detached process (which takes the "ffmpeg" lock, so
// two sessions do not install twice) and returns, so a session is never held up for minutes. A failed install is remembered for six
// hours so every session start does not retry it. Never fails a session. What it prints (stdout) reaches the agent's context.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { detach } from "../../../lib/exec.mjs";
import { ffmpegFailedFile } from "../../../lib/home.mjs";
import { isMain } from "../../../lib/is-main.mjs";
import { ffmpegFound } from "../../../lib/platform.mjs";
import { installFfmpeg } from "../../../lib/setup.mjs";

const BACKOFF = 6 * 60 * 60_000;
const failedRecently = () => { try { return Date.now() - Number(JSON.parse(readFileSync(ffmpegFailedFile(), "utf8")).at) < BACKOFF; } catch { return false; } };

if (isMain(import.meta.url)) {
  if (ffmpegFound()) process.exit(0);
  if (process.argv[2] === "--install") {
    const file = ffmpegFailedFile();
    try { await installFfmpeg({ waitMs: 10 * 60_000 }); rmSync(file, { force: true }); } catch (e) {
      try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify({ at: Date.now(), error: String(e.message).split("\n")[0].slice(0, 200) }) + "\n"); } catch { /* nothing to record into */ }
    }
  } else if (failedRecently()) {
    console.log("runit: the video recorder (ffmpeg) is not installed and the last attempt failed. Run /runit:setup to see why; video clips need it.");
  } else {
    detach(process.execPath, [fileURLToPath(import.meta.url), "--install"]);
    console.log("runit: installing the video recorder (ffmpeg) in the background, one time. Clips can be recorded once it is done; /runit:doctor shows when.");
  }
}
