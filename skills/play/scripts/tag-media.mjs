#!/usr/bin/env node
// Stamps a run's evidence files with who made them, so a file is self-describing wherever it travels:
//   clip (.webm)  Matroska tags: RUNIT_GENERATOR=runit, run id, ticket, journey, params, environment, mode,
//                 status counts and RUNIT_MARKERS (one entry per check, error and question, with its clip time).
//   screenshot    PNG tEXt chunks with the same identity plus RUNIT_CLIP (the clip it belongs to) and RUNIT_AT (when).
// Everything comes from the validated run.json, so tags never disagree with a verdict. Re-running replaces the tags.
// Usage: tag-media.mjs <run.json>   (clip and screenshot paths in run.json are relative to the run.json folder)
//
// A marker is one moment in the clip:
//   pass / fail   a step with an assertion (its screenshot, if any, is attached)
//   error         a step with a screenshot, console or network error and no assertion
//   question      an observation no AC covers (severity in `severity`)
// Steps without a videoTimestamp are not in the clip and get no marker. "2@00:14" means take 2 at 00:14.
import { appendFileSync, closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { crc32 } from "node:zlib";
import { spawnSync } from "node:child_process";
import { basename, dirname, resolve } from "node:path";
import { ffmpegBinaries } from "../../../lib/platform.mjs";
import { paramsOf } from "../../../lib/runs.mjs";
import { validateRun, warnRun } from "./validate-run.mjs";
import { isMain } from "../../../lib/is-main.mjs";

export function parseTimestamp(ts) {
  const m = String(ts ?? "").match(/^(\d+):(\d{2})$/);
  return m ? { seconds: Number(m[1]) * 60 + Number(m[2]) } : null;
}

export function buildMarkers(run) {
  const markers = [];
  for (const ac of run.acs ?? []) {
    for (const s of ac.steps ?? []) {
      const t = parseTimestamp(s.videoTimestamp);
      if (!t) continue;
      const noisy = s.screenshot || s.console?.length || s.network?.length;
      const kind = s.assertion ? (s.assertion.passed ? "pass" : "fail") : noisy ? "error" : null;
      if (!kind) continue;
      markers.push({
        ...t,
        at: s.videoTimestamp,
        kind,
        ac: ac.id,
        acStatus: ac.status,
        step: s.n,
        label: s.assertion?.locator ?? s.action,
        expected: s.assertion?.expected ?? s.expected ?? null,
        observed: s.assertion?.observed ?? s.observed ?? null,
        screenshot: s.screenshot || null,
        console: s.console ?? [],
        network: s.network ?? [],
      });
    }
  }
  for (const q of run.questions ?? []) {
    const t = parseTimestamp(q.videoTimestamp);
    if (!t) continue;
    markers.push({ ...t, at: q.videoTimestamp, kind: "question", severity: q.severity, ac: q.relatedAc ?? null, label: q.text, screenshot: q.screenshot || null });
  }
  markers.sort((a, b) => a.seconds - b.seconds);
  return {
    version: 1,
    runId: run.runId,
    ticket: run.ticket,
    env: { ...run.env, params: paramsOf(run.env) },
    mode: run.mode,
    runner: run.runner,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt ?? null,
    video: run.video ?? null,
    counts: Object.fromEntries(["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"].map((s) => [s, (run.acs ?? []).filter((a) => a.status === s).length])),
    markers,
  };
}

// The readable parts of the run that a clip should carry (criteria wording and the agent's questions), so a clip
// opened on its own in runit shows more than bare ids. Kept out of the PNG tags: only the clip carries them.
export function clipDetails(run) {
  return {
    ...(run.effort ? { RUNIT_EFFORT: JSON.stringify(run.effort) } : {}), // model and tokens of this clip's rehearsal and recording (effort.mjs --into)
    RUNIT_ACS: JSON.stringify((run.acs ?? []).map((a) => ({ id: a.id, text: a.text ?? a.title ?? "", status: a.status, reason: a.reason ?? "", sourceQuote: a.sourceQuote ?? "", steps: (a.steps ?? []).length }))),
    RUNIT_QUESTIONS: JSON.stringify((run.questions ?? []).map((q) => ({ id: q.id, severity: q.severity, text: q.text, ac: q.relatedAc ?? null, at: q.videoTimestamp ?? null }))),
  };
}

export function runTags(run, doc = buildMarkers(run)) {
  const e = { ...run.env, params: paramsOf(run.env) };
  const host = (() => { try { return new URL(e.url).host; } catch { return e.url ?? ""; } })();
  return {
    RUNIT_GENERATOR: "runit",
    RUNIT_RUN_ID: run.runId,
    RUNIT_TICKET: run.ticket?.key ?? "",
    RUNIT_TICKET_URL: run.ticket?.url ?? "",
    RUNIT_TICKET_TITLE: run.ticket?.title ?? "",
    RUNIT_RUNNER: run.runner ?? "",
    RUNIT_JOURNEY: e.journeyName ?? "",
    RUNIT_PARAMS: JSON.stringify(e.params),
    RUNIT_ENV: host,
    RUNIT_MODE: run.mode ?? "",
    RUNIT_STARTED: run.startedAt ?? "",
    RUNIT_COUNTS: JSON.stringify(doc.counts),
  };
}

// PNG: insert tEXt chunks right after IHDR, dropping any RUNIT_ chunk from an earlier run of this script.
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
export function tagPng(buf, tags) {
  if (buf.subarray(0, 8).toString("latin1") !== "\x89PNG\r\n\x1a\n") throw new Error("not a PNG");
  const kept = [];
  for (let o = 8; o < buf.length; ) {
    const len = buf.readUInt32BE(o);
    const type = buf.toString("latin1", o + 4, o + 8);
    const whole = buf.subarray(o, o + 12 + len);
    if (!(type === "tEXt" && whole.toString("latin1", 8, 14) === "RUNIT_")) kept.push(whole);
    o += 12 + len;
  }
  const text = Object.entries(tags).map(([k, v]) => chunk("tEXt", Buffer.from(`${k}\0${String(v).replace(/[^\x20-\x7e]/g, "?")}`, "latin1")));
  return Buffer.concat([buf.subarray(0, 8), kept[0], ...text, ...kept.slice(1)]);
}
export function readPngTags(buf) {
  const tags = {};
  for (let o = 8; o < buf.length; o += 12 + buf.readUInt32BE(o)) {
    if (buf.toString("latin1", o + 4, o + 8) === "tEXt") {
      const [k, v] = buf.toString("latin1", o + 8, o + 8 + buf.readUInt32BE(o)).split("\0");
      if (k.startsWith("RUNIT_")) tags[k] = v;
    }
  }
  return tags;
}

// WebM fallback for when no ffmpeg can remux the clip (VP9 clips fail with Playwright's build): append a Matroska
// Tags element as the last child of the Segment and grow the Segment size to match. Nothing is re-encoded.
const ebmlSize = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n) | (1n << 56n)); return b; };
const ebml = (id, ...kids) => { const body = Buffer.concat(kids); return Buffer.concat([Buffer.from(id.toString(16).padStart(id > 0xffff ? 8 : 4, "0"), "hex"), ebmlSize(body.length), body]); };
export function appendTags(file, tags) {
  const fd = openSync(file, "r+");
  try {
    const head = Buffer.alloc(64), size = fstatSync(fd).size;
    readSync(fd, head, 0, 64, 0);
    const vint = (o) => { let len = 1; while (len <= 8 && !(head[o] & (0x80 >> (len - 1)))) len++; return { len, value: len > 8 ? null : BigInt(head[o] & ((0x80 >> (len - 1)) - 1)) }; };
    if (head.readUInt32BE(0) !== 0x1a45dfa3) return { ok: false, problem: "not a Matroska file" };
    const h = vint(4);
    for (let i = 1; i < h.len; i++) h.value = h.value * 256n + BigInt(head[4 + i]);
    const seg = 4 + h.len + Number(h.value);
    if (head.readUInt32BE(seg) !== 0x18538067) return { ok: false, problem: "no Segment after the EBML header" };
    const sz = vint(seg + 4), unknownSize = head.subarray(seg + 5, seg + 4 + sz.len).every((b) => b === 0xff) && (head[seg + 4] & ((0x80 >> (sz.len - 1)) - 1)) === (0x80 >> (sz.len - 1)) - 1;
    let value = sz.value;
    for (let i = 1; i < sz.len; i++) value = value * 256n + BigInt(head[seg + 4 + i]);
    const start = seg + 4 + sz.len;
    if (!unknownSize && start + Number(value) !== size) return { ok: false, problem: "the Segment does not end at the end of the file" };
    const simple = (k, v) => ebml(0x67c8, ebml(0x45a3, Buffer.from(k)), ebml(0x4487, Buffer.from(String(v))));
    const tagsEl = ebml(0x1254c367, ebml(0x7373, ebml(0x63c0), ...Object.entries(tags).map(([k, v]) => simple(k, v))));
    appendFileSync(file, tagsEl);
    if (!unknownSize) {
      const grown = Buffer.alloc(sz.len); let v = value + BigInt(tagsEl.length);
      for (let i = sz.len - 1; i >= 0; i--) { grown[i] = Number(v & 0xffn); v >>= 8n; }
      grown[0] |= 0x80 >> (sz.len - 1);
      writeSync(fd, grown, 0, sz.len, seg + 4);
    }
    return { ok: true, via: "appended" };
  } finally { closeSync(fd); }
}

// WebM: remux without re-encoding. Tries every Playwright ffmpeg build, newest first.
export function tagWebm(file, tags, { binaries = ffmpegBinaries(), run = spawnSync } = {}) {
  const tmp = file.replace(/\.webm$/, "") + ".tagged.webm";
  let last = "";
  for (const ff of binaries) {
    const args = ["-hide_banner", "-loglevel", "error", "-y", "-i", file, "-map", "0", "-c", "copy", ...Object.entries(tags).flatMap(([k, v]) => ["-metadata", `${k}=${v}`]), tmp];
    const r = run(ff, args, { encoding: "utf8" });
    if (r.status === 0 && existsSync(tmp)) {
      renameSync(tmp, file);
      return { ok: true };
    }
    last = String(r.stderr || r.error || "").trim().split("\n")[0];
    rmSync(tmp, { force: true });
  }
  const fallback = appendTags(file, tags);
  if (fallback.ok) return fallback;
  return { ok: false, problem: binaries.length ? `could not tag ${basename(file)}: ${last} (and ${fallback.problem})` : `could not tag ${basename(file)}: no Playwright ffmpeg found (run /runit:setup to install it) and ${fallback.problem}` };
}

export function tagRun(runFile, { binaries } = {}) {
  const run = JSON.parse(readFileSync(runFile, "utf8"));
  const errors = validateRun(run);
  if (errors.length) return { ok: false, problem: `invalid run.json:\n${errors.map((x) => `- ${x}`).join("\n")}` };
  const dir = dirname(resolve(runFile));
  const doc = buildMarkers(run);
  const base = runTags(run, doc);
  const clip = run.video?.path ? resolve(dir, run.video.path) : null;
  const done = { clip: null, screenshots: [], missing: [] };
  if (clip) {
    if (!existsSync(clip)) done.missing.push(run.video.path);
    else {
      const r = tagWebm(clip, { ...base, ...clipDetails(run), RUNIT_MARKERS: JSON.stringify(doc.markers) }, { binaries });
      if (!r.ok) return r;
      done.clip = basename(clip);
    }
  }
  const shots = new Map();
  for (const m of doc.markers) if (m.screenshot && !shots.has(m.screenshot)) shots.set(m.screenshot, m);
  for (const ac of run.acs ?? []) for (const s of ac.steps ?? []) if (s.screenshot && !shots.has(s.screenshot)) shots.set(s.screenshot, { at: s.videoTimestamp ?? "", ac: ac.id, step: s.n });
  for (const [name, m] of shots) {
    const p = resolve(dir, name);
    if (!existsSync(p)) { done.missing.push(name); continue; }
    const tags = { ...base, RUNIT_AC: m.ac ?? "", RUNIT_CLIP: done.clip ?? (clip ? basename(clip) : ""), RUNIT_AT: m.at ?? m.videoTimestamp ?? "" };
    writeFileSync(p, tagPng(readFileSync(p), tags));
    done.screenshots.push(name);
  }
  return { ok: true, ...done, warnings: warnRun(run) };
}

if (isMain(import.meta.url)) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: tag-media.mjs <run.json>");
    process.exit(2);
  }
  const r = tagRun(file);
  if (!r.ok) {
    console.error(r.problem);
    process.exit(1);
  }
  for (const w of r.warnings) console.error(`warning: ${w}`);
  console.log(`tagged clip: ${r.clip ?? "none"}; screenshots: ${r.screenshots.length}${r.missing.length ? `; files not found: ${r.missing.join(", ")}` : ""}`);
  if (r.missing.length) process.exit(1);
}
