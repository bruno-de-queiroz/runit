import { test } from "node:test";
import assert from "node:assert/strict";
import { parseInfo, checkClip, parseArgs } from "../skills/play/scripts/check-clip.mjs";

test("duration and frame size are read from ffmpeg output", () => {
  const err = "  Duration: 00:01:19.44, start: 0.000000, bitrate: 830 kb/s\n  Stream #0:0(eng): Video: vp9 (libvpx-vp9) (Profile 0), yuv420p(tv, progressive), 1440x900, SAR 1:1 DAR 8:5, 25 fps";
  assert.deepEqual(parseInfo(err), { seconds: 79.44, width: 1440, height: 900 });
  assert.deepEqual(parseInfo("garbage"), { seconds: null, width: null, height: null });
});

test("missing clip or missing ffmpeg fail with a plain reason", () => {
  assert.match(checkClip("/nope/clip.webm").problem, /not found/);
  assert.match(checkClip(new URL(import.meta.url).pathname, { binaries: [] }).problem, /runit:setup/);
});

test("a build that cannot decode is skipped for the next one", () => {
  const calls = [];
  const run = (ff, args) => {
    calls.push(ff);
    if (args.length === 3) return { stderr: "Duration: 00:00:10.00, x\n Video: vp9, yuv420p, 1440x900," };
    return ff === "old" ? { status: 1, stderr: "no decoder found for: vp9" } : { status: 1, stderr: "Encoder not found" };
  };
  const r = checkClip(new URL(import.meta.url).pathname, { binaries: ["old", "new"], run });
  assert.equal(r.ok, false);
  assert.deepEqual(calls, ["old", "old", "new", "new"]);
  assert.match(r.problem, /Encoder not found/);
});

test("--at may come before or after the clip, and must be a non-negative number", () => {
  assert.deepEqual(parseArgs(["a.webm", "--at", "12"]), { clip: "a.webm", at: 12, bad: false });
  assert.deepEqual(parseArgs(["--at", "12", "a.webm"]), { clip: "a.webm", at: 12, bad: false });
  assert.deepEqual(parseArgs(["a.webm"]), { clip: "a.webm", at: null, bad: false });
  assert.equal(parseArgs(["a.webm", "--at", "soon"]).bad, true);
  assert.equal(parseArgs(["a.webm", "--at", "-1"]).bad, true);
  assert.equal(parseArgs(["--at", "3"]).clip, null);
});
