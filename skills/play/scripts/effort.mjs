#!/usr/bin/env node
// Measures the time and token effort of a test session from the Claude Code transcript and the clips.
// Measured numbers only: if the transcript cannot be read it says so and prints nothing else.
// Usage: effort.mjs [--out <session-usage.json>] [--into <run.json>]... [--transcript <file>] [--marker <text>] [--since <ISO time>] [--tests-end <ISO time>] [--until <ISO time>] [--clip <file.webm>]...
//   --transcript  default: the newest ~/.claude/projects/*/*.jsonl
//   --marker      text of the user turn that started the run (default: the /runit:play command turn); the LAST match starts the window, so an earlier run in the same session is not counted
//   --since       start the window at this time instead of at a marker (use it when the run was started without the slash command)
//   --tests-end   when the browser tests finished (default: not reported); the rest is reporting and waiting
//   --until       end of the window (default: the last transcript row)
//   --clip        a recording; its duration is read with Playwright's ffmpeg (repeat the flag per clip)
// Prints a JSON object and the "Effort" lines for the report and the ticket comment.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { ffmpegBinaries } from "../../../lib/platform.mjs";
import { isMain } from "../../../lib/is-main.mjs";

export function newestTranscript(root = join(homedir(), ".claude", "projects")) {
  if (!existsSync(root)) return null;
  let best = null;
  for (const dir of readdirSync(root)) {
    const d = join(root, dir);
    if (!statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d)) {
      if (!f.endsWith(".jsonl")) continue;
      const p = join(d, f);
      const m = statSync(p).mtimeMs;
      if (!best || m > best.m) best = { p, m };
    }
  }
  return best?.p ?? null;
}

const textOf = (row) => JSON.stringify(row?.message ?? {}).slice(0, 4000);

// rows: parsed transcript lines. Counts every assistant message id once, from the marker turn on.
// The command tag only: the plain text "runit:play" also sits in the skill list of every turn's context, so it
// would match turns that did not start a run.
const DEFAULT_MARKER = /<command-name>\/?runit:play<\/command-name>/;
const blank = () => ({ calls: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0 });
const add = (to, u) => {
  to.calls += 1;
  to.input += u.input_tokens ?? 0;
  to.output += u.output_tokens ?? 0;
  to.cacheWrite += u.cache_creation_input_tokens ?? 0;
  to.cacheRead += u.cache_read_input_tokens ?? 0;
};
// The flow file of a journey (~/.runit/runs/<run-id>-<journey>/flow.js) is rehearsed and recorded with browser_run_code_unsafe:
// the first call on it ends the pre-flight, the last one ends that journey's clip. Returns the folder name, or null.
const flowOf = (row) => {
  for (const b of Array.isArray(row.message?.content) ? row.message.content : []) {
    const f = b?.type === "tool_use" && /browser_run_code_unsafe$/.test(b.name ?? "") ? b.input?.filename : null;
    const m = typeof f === "string" && f.match(/([^/\\]+)[/\\]flow\.js$/);
    if (m) return m[1];
  }
  return null;
};

export function sumUsage(rows, { marker = DEFAULT_MARKER, until = null, since = null } = {}) {
  const hit = (t) => (marker instanceof RegExp ? marker.test(t) : t.includes(marker));
  const start = since ? rows.findIndex((r) => r.timestamp >= since) : rows.findLastIndex((r) => r.type === "user" && hit(textOf(r)));
  if (start < 0) return { error: since ? `no transcript row at or after ${since}` : `marker "${marker}" not found in the transcript (pass --since <ISO time> to start the window at a time)` };
  const window = [];
  for (const r of rows.slice(start)) {
    if (until && r.timestamp && Date.parse(r.timestamp) > Date.parse(until)) break;
    window.push(r);
  }
  // Every flow.js call of the window, in order. A row belongs to the team of the next call at or after it: that team's setup (identity
  // switch, writing its flow) and its rehearsals and recording all count as its clip. Before the first call is pre-flight, after
  // the last one is reporting.
  const flows = [];
  window.forEach((r, i) => { const t = flowOf(r); if (t) flows.push([i, t]); });
  const phaseAt = (i) => {
    if (!flows.length || i < flows[0][0]) return "preflight";
    return flows.find(([at]) => at >= i)?.[1] ?? "reporting";
  };
  // Claude Code writes one row per content block, all with the same message id and usage: a message is placed by its row that
  // holds the flow call, else by its first row.
  const rowOf = new Map();
  window.forEach((r, i) => {
    const id = r.message?.id ?? r.uuid;
    if (r.type !== "assistant" || !r.message?.usage || id == null) return;
    if (!rowOf.has(id) || (flowOf(r) && !flowOf(window[rowOf.get(id)]))) rowOf.set(id, i);
  });
  const total = blank();
  const phases = { preflight: blank(), clips: {}, reporting: blank() };
  const models = new Map(); // phase -> model -> calls
  const seen = new Set();
  const stamps = [];
  window.forEach((r, i) => {
    if (r.timestamp) stamps.push(r.timestamp);
    const m = r.message;
    if (r.type !== "assistant" || !m?.usage) return;
    const id = m.id ?? r.uuid;
    if (seen.has(id)) return;
    seen.add(id);
    const ph = phaseAt(rowOf.get(id));
    const into = ph === "preflight" || ph === "reporting" ? phases[ph] : (phases.clips[ph] ??= blank());
    add(total, m.usage);
    add(into, m.usage);
    if (m.model && m.model !== "<synthetic>") {
      const per = models.get(into) ?? new Map();
      per.set(m.model, (per.get(m.model) ?? 0) + 1);
      models.set(into, per);
    }
  });
  if (!total.calls) return { error: "no model call in the window (check --since/--until: times are compared as UTC ISO strings ending in Z)" };
  const top = (u) => [...(models.get(u) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; // the model that made most of the calls
  for (const u of [phases.preflight, phases.reporting, ...Object.values(phases.clips)]) u.model = top(u);
  const all = new Map();
  for (const per of models.values()) for (const [k, n] of per) all.set(k, (all.get(k) ?? 0) + n);
  const model = [...all].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { ...total, model, ...phases, from: stamps[0] ?? null, to: stamps.at(-1) ?? null };
}

const mins = (ms) => Math.round(ms / 60000);
const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const hhmm = (iso) => iso.slice(11, 16);

export function clipSeconds(file) {
  const ff = ffmpegBinaries()[0];
  if (!ff) return null;
  const out = spawnSync(ff, ["-i", file], { encoding: "utf8" }).stderr ?? "";
  const m = out.match(/Duration: (\d+):(\d+):(\d+\.\d+)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

export function effortLines(sum, { testsEnd = null, clips = [] } = {}) {
  const wall = mins(Date.parse(sum.to) - Date.parse(sum.from));
  const lines = [];
  let time = `- Time: about ${wall} minutes wall-clock, from ${hhmm(sum.from)} UTC to ${hhmm(sum.to)} UTC.`;
  if (testsEnd) time += ` The browser tests finished at about ${hhmm(testsEnd)} UTC; the rest is reporting and time spent waiting for the runner's replies.`;
  else time += " This includes time spent waiting for the runner's replies.";
  const secs = clips.filter((c) => c != null);
  if (secs.length) time += ` Screen recordings total ${clock(secs.reduce((a, b) => a + b, 0))} (${secs.map(clock).join(", ")}).`;
  lines.push(time);
  lines.push(
    `- Tokens (agent session, same window, read from the session transcript${sum.model ? `, model ${sum.model}` : ""}): ${sum.calls} model calls, ${k(sum.output)} output tokens, ${sum.input} uncached input tokens, ${k(sum.cacheWrite)} cache-write tokens and ${k(sum.cacheRead)} cache-read tokens (the growing context is re-read on every call). Roughly ${k(sum.input + sum.cacheWrite + sum.cacheRead)} input tokens processed in total. Posting the report is not included. No cost estimate.`,
  );
  const part = (name, u) => `${name}: ${k(u.input + u.cacheWrite + u.cacheRead + u.output)} tokens in ${u.calls} calls${u.model ? ` (${u.model})` : ""}`;
  if (sum.preflight && Object.keys(sum.clips ?? {}).length)
    lines.push(`- By phase: ${[part("pre-flight", sum.preflight), ...Object.entries(sum.clips).map(([t, u]) => part(`clip ${t} (rehearsal and recording)`, u)), part("after the recordings", sum.reporting)].join("; ")}.`);
  return lines;
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
  };
  const clipFiles = args.flatMap((a, i) => (a === "--clip" ? [args[i + 1]] : []));
  const file = opt("--transcript") ?? newestTranscript();
  if (!file || !existsSync(file)) {
    console.log("not measured: no readable transcript found (pass --transcript <file>)");
    process.exit(0);
  }
  const rows = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const sum = sumUsage(rows, { marker: opt("--marker") ?? DEFAULT_MARKER, until: opt("--until"), since: opt("--since") });
  if (sum.error) {
    console.log(`not measured: ${sum.error}`);
    process.exit(0);
  }
  const clips = clipFiles.map(clipSeconds);
  const report = { version: 1, ...sum, clipSeconds: clips, limits: "main session only: agents it spawned keep their own transcripts and are not counted" };
  console.log(JSON.stringify(report, null, 2));
  const out = opt("--out")?.replace(/^~(?=\/)/, homedir());
  if (out) writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  // Each run.json gets the usage of its own clip (rehearsal and recording): the folder of its flow is named by its runId.
  // A flow folder is <run-id>-<journey-slug>: it goes to the run with the longest id it starts with (ids can be prefixes of each other).
  const into = args.flatMap((a, i) => (a === "--into" ? [args[i + 1]] : [])).map((f) => ({ f, run: JSON.parse(readFileSync(f, "utf8")) }));
  for (const { f, run } of into) {
    const own = Object.entries(sum.clips).find(([k]) => (k === run.runId || k.startsWith(`${run.runId}-`)) && !into.some((o) => o.run.runId.length > run.runId.length && (k === o.run.runId || k.startsWith(`${o.run.runId}-`))));
    const { model, calls, input, output, cacheWrite, cacheRead } = own?.[1] ?? {};
    if (calls == null) console.log(`${f}: no flow.js call for run ${run.runId} in the window, effort not written`);
    else writeFileSync(f, JSON.stringify({ ...run, effort: { model, calls, input, output, cacheWrite, cacheRead } }, null, 2) + "\n");
  }
  console.log("\n**Effort**\n" + effortLines(sum, { testsEnd: opt("--tests-end"), clips }).join("\n"));
}
