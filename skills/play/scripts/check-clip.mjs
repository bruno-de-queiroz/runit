#!/usr/bin/env node
// Checks a recorded clip in one command: duration, frame size, and one small PNG frame to look at.
// Usage: check-clip.mjs <clip.webm> [--at <seconds>]
// Prints the facts and the path of the frame (in the temp folder, never next to the clip); read that PNG to confirm
// the page text is readable.
// Tries every Playwright ffmpeg build, newest first (older builds cannot decode VP9 clips).
// The frame is scaled to at most 1280 px wide so looking at it costs few tokens.
import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { spawnSync } from "node:child_process";
import { ffmpegBinaries } from "../../../lib/platform.mjs";
import { isMain } from "../../../lib/is-main.mjs";

export function parseInfo(stderr) {
  const d = stderr.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const s = stderr.match(/Video: .*?, (\d{2,5})x(\d{2,5})/);
  return {
    seconds: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : null,
    width: s ? Number(s[1]) : null,
    height: s ? Number(s[2]) : null,
  };
}

export function checkClip(clip, { at = null, binaries = ffmpegBinaries(), run = spawnSync } = {}) {
  if (!existsSync(clip)) return { ok: false, problem: `clip not found: ${clip}` };
  if (!binaries.length) return { ok: false, problem: "no Playwright ffmpeg found: run /runit:setup (it installs the video recorder)" };
  const frame = join(tmpdir(), basename(clip).replace(/\.webm$/, "") + ".check.png");
  let last = "";
  for (const ff of binaries) {
    const info = parseInfo(run(ff, ["-hide_banner", "-i", clip], { encoding: "utf8" }).stderr ?? "");
    if (info.seconds == null) continue;
    const t = at ?? Math.min(5, Math.max(0, info.seconds / 2));
    rmSync(frame, { force: true });
    const r = run(ff, ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(t), "-i", clip, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", frame], { encoding: "utf8" });
    if (r.status === 0 && existsSync(frame)) return { ok: true, ...info, frameAt: t, frame };
    last = (r.stderr ?? "").trim().split("\n").at(-1);
  }
  return { ok: false, problem: `no ffmpeg build could read a frame${last ? `: ${last}` : ""}` };
}

// The clip is the one argument that is neither a flag nor the value of --at, so the flag may come first.
export function parseArgs(argv) {
  const i = argv.indexOf("--at");
  const at = i > -1 ? Number(argv[i + 1]) : null;
  const clip = argv.find((a, j) => !a.startsWith("--") && !(i > -1 && j === i + 1)) ?? null;
  return { clip, at, bad: at !== null && !(Number.isFinite(at) && at >= 0) };
}

if (isMain(import.meta.url)) {
  const { clip, at, bad } = parseArgs(process.argv.slice(2));
  if (!clip || bad) {
    console.log("usage: check-clip.mjs <clip.webm> [--at <seconds>]   (--at: the moment to take the frame from; default: the middle, at most 5s)");
    process.exit(1);
  }
  const r = checkClip(clip, { at });
  if (!r.ok) {
    console.log(`FAIL ${r.problem}`);
    process.exit(1);
  }
  const m = Math.floor(r.seconds / 60);
  const s = Math.round(r.seconds % 60);
  console.log(`ok   ${r.width}x${r.height}, ${m}:${String(s).padStart(2, "0")} long`);
  console.log(`next: read ${r.frame} (frame at ${r.frameAt}s). The page text must be readable.`);
}
