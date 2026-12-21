import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { deflateSync } from "node:zlib";
import { existsSync } from "node:fs";
import { parseTimestamp, buildMarkers, runTags, tagPng, readPngTags, tagWebm, tagRun } from "../skills/play/scripts/tag-media.mjs";

const load = () => JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
const SCRIPT = new URL("../skills/play/scripts/tag-media.mjs", import.meta.url).pathname;
import { crc32 } from "node:zlib";
const png = () => {
  const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc32(b), b.length + 4); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), ch("IHDR", ihdr), ch("IDAT", deflateSync(Buffer.from([0, 255, 0, 0]))), ch("IEND", Buffer.alloc(0))]);
};

test("a timestamp is mm:ss from the start of the run's one clip; the old take@mm:ss form is not read", () => {
  assert.deepEqual(parseTimestamp("00:12"), { seconds: 12 });
  assert.deepEqual(parseTimestamp("01:14"), { seconds: 74 });
  assert.equal(parseTimestamp("2@01:14"), null);
  assert.equal(parseTimestamp(null), null);
  assert.equal(parseTimestamp("soon"), null);
});

test("markers carry run context, counts, and a pass and a question marker", () => {
  const doc = buildMarkers(load());
  assert.equal(doc.env.journeyName, "Example journey");
  assert.deepEqual(doc.env.params.map((p) => p.label), ["Team", "Project", "Locale"]);
  assert.equal(doc.ticket.key, "PJM-123");
  assert.equal(doc.counts.PASS, 1);
  assert.equal(doc.counts.NOT_RUN, 1);
  assert.deepEqual(doc.markers.map((m) => [m.kind, m.at]), [["pass", "00:12"], ["question", "00:14"]]);
});

test("a failed assertion is a fail marker and keeps its screenshot", () => {
  const run = load();
  run.acs[0].steps[0].assertion.passed = false;
  assert.equal(buildMarkers(run).markers[0].kind, "fail");
  assert.equal(buildMarkers(run).markers[0].screenshot, "20261207-1432-ab12-A1_step-1.png");
});

test("a console error without an assertion is an error marker; a step outside the clip has none", () => {
  const run = load();
  const step = { n: 2, action: "Wait", expected: "x", observed: "y", screenshot: "", console: ["boom"], network: [], videoTimestamp: "00:20" };
  run.acs[0].steps.push(step, { ...step, n: 3, videoTimestamp: null });
  const m = buildMarkers(run).markers.filter((x) => x.step >= 2);
  assert.deepEqual(m.map((x) => [x.kind, x.seconds]), [["error", 20]]);
});

test("run tags identify the generator, run, ticket, journey, parameters and environment host", () => {
  const t = runTags(load());
  assert.equal(t.RUNIT_GENERATOR, "runit");
  assert.equal(t.RUNIT_RUN_ID, "20261207-1432-ab12");
  assert.equal(t.RUNIT_TICKET, "PJM-123");
  assert.equal(t.RUNIT_JOURNEY, "Example journey");
  assert.deepEqual(JSON.parse(t.RUNIT_PARAMS)[1], { label: "Project", value: "example-project" });
  assert.equal(t.RUNIT_ENV, "localhost:3001");
});

test("PNG tags are written, replaced on a second run, and the image stays intact", () => {
  const a = tagPng(png(), { RUNIT_RUN_ID: "r1", RUNIT_CLIP: "t.webm" });
  assert.deepEqual(readPngTags(a), { RUNIT_RUN_ID: "r1", RUNIT_CLIP: "t.webm" });
  const b = tagPng(a, { RUNIT_RUN_ID: "r2" });
  assert.deepEqual(readPngTags(b), { RUNIT_RUN_ID: "r2" });
  assert.ok(b.includes(Buffer.from("IDAT")) && b.subarray(-12).includes(Buffer.from("IEND")));
  assert.throws(() => tagPng(Buffer.from("nope"), {}), /not a PNG/);
});

test("webm: remuxes without re-encoding, tries the next ffmpeg, replaces the file", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-webm-"));
  const f = join(dir, "t.webm");
  writeFileSync(f, "old");
  const calls = [];
  const run = (ff, args) => {
    calls.push([ff, args]);
    if (ff === "bad") return { status: 1, stderr: "no vp9\n" };
    writeFileSync(args.at(-1), "new");
    return { status: 0 };
  };
  assert.deepEqual(tagWebm(f, { RUNIT_RUN_ID: "r1" }, { binaries: ["bad", "good"], run }), { ok: true });
  assert.equal(readFileSync(f, "utf8"), "new");
  const a = calls[1][1];
  assert.deepEqual(a.slice(a.indexOf("-c"), a.indexOf("-c") + 2), ["-c", "copy"]);
  assert.ok(a.includes("RUNIT_RUN_ID=r1"));
  assert.equal(existsSync(join(dir, "t.tagged.webm")), false);
  assert.match(tagWebm(f, {}, { binaries: ["bad"], run }).problem, /no vp9/);
  assert.equal(readFileSync(f, "utf8"), "new");
  assert.match(tagWebm(f, {}, { binaries: [] }).problem, /no Playwright ffmpeg/);
});

test("tagRun tags the clip and the screenshot, which points at its clip; invalid runs are refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-run-"));
  const run = load();
  writeFileSync(join(dir, "run.json"), JSON.stringify(run));
  writeFileSync(join(dir, run.video.path), "x");
  writeFileSync(join(dir, "20261207-1432-ab12-Q1.png"), png());
  const r = tagRun(join(dir, "run.json"), { binaries: ["ff"] });
  assert.equal(r.ok, false); // "ff" is not a real binary
  const shotOnly = JSON.parse(JSON.stringify(run));
  shotOnly.video = null;
  writeFileSync(join(dir, "run.json"), JSON.stringify(shotOnly));
  const ok = tagRun(join(dir, "run.json"));
  assert.ok(ok.ok);
  assert.deepEqual(ok.warnings, []);
  assert.ok(ok.screenshots.includes("20261207-1432-ab12-Q1.png"));
  const tags = readPngTags(readFileSync(join(dir, "20261207-1432-ab12-Q1.png")));
  assert.equal(tags.RUNIT_RUN_ID, run.runId);
  assert.equal(tags.RUNIT_AT, "00:14");
  writeFileSync(join(dir, "bad.json"), "{}");
  assert.equal(tagRun(join(dir, "bad.json")).ok, false);
});

test("CLI refuses an invalid run.json", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-tag-"));
  const bad = join(dir, "bad.json");
  writeFileSync(bad, "{}");
  assert.equal(spawnSync("node", [SCRIPT, bad], { encoding: "utf8" }).status, 1);
  assert.equal(spawnSync("node", [SCRIPT], { encoding: "utf8" }).status, 2);
});

test("appendTags: stamps a clip ffmpeg cannot remux, keeping the Segment size consistent", async () => {
  const { appendTags } = await import("../skills/play/scripts/tag-media.mjs");
  const { mkdtempSync, writeFileSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const f = join(mkdtempSync(join(tmpdir(), "runit-wm-")), "c.webm");
  const void_ = Buffer.from([0xec, 0x84, 0, 0, 0, 0]);
  const segSize = Buffer.alloc(8); segSize.writeBigUInt64BE(BigInt(void_.length) | (1n << 56n));
  writeFileSync(f, Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x80]), Buffer.from([0x18, 0x53, 0x80, 0x67]), segSize, void_]));
  assert.deepEqual(appendTags(f, { RUNIT_GENERATOR: "runit", RUNIT_TICKET: "SC-1" }), { ok: true, via: "appended" });
  const b = readFileSync(f);
  assert.equal(b.readBigUInt64BE(9) & ((1n << 56n) - 1n), BigInt(b.length - 17), "Segment size covers the appended Tags");
  assert.ok(b.includes("RUNIT_TICKET") && b.includes("SC-1"));
  writeFileSync(f, "not matroska at all, just text, padded to be long enough to read a header from");
  assert.equal(appendTags(f, {}).ok, false);
});

test("a clip carries its own model and tokens when the run has them", async () => {
  const { clipDetails } = await import("../skills/play/scripts/tag-media.mjs");
  assert.equal(JSON.parse(clipDetails({ effort: { model: "m", calls: 1 } }).RUNIT_EFFORT).model, "m");
  assert.equal("RUNIT_EFFORT" in clipDetails({}), false);
});
