#!/usr/bin/env node
// Writes the summary for a run, in the layout of references/summary-template.md, from the validated run.json
// files of one run (one per journey). It only writes a local file, <base-run-id>-summary.md, next to them: it never posts anything.
// runit shows and edits that file; the comment is posted only when the runner asks the agent to.
// Usage: summary.mjs <run.json>... [--footer "<effort line>"] [--out <file>]
//   <base-run-id> is the run id without the journey suffix: the longest common prefix of the run ids (the run id itself for one journey).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isMain } from "../../../lib/is-main.mjs";
import { tilde } from "../../../lib/home.mjs";
import { readPublish } from "../../../lib/publish.mjs";
import { baseName } from "../../../lib/platform.mjs";
import { paramsOf } from "../../../lib/run-file.mjs";
import { isKey } from "../../../lib/url.mjs";

const EMOJI = { PASS: "✅", FAIL: "❌", BLOCKED: "🚫", UNVERIFIABLE: "❓", NOT_RUN: "⚪" };

export function baseRunId(runIds) {
  if (runIds.length === 1) return runIds[0];
  const parts = runIds.map((id) => id.split("-"));
  const common = [];
  for (let i = 0; parts.every((p) => p[i] !== undefined && p[i] === parts[0][i]); i++) common.push(parts[0][i]);
  return common.join("-") || runIds[0];
}

// The id every file of a go shares: the runs' own `session`, else what their ids have in common.
export const sessionOf = (runs) => { const s = new Set(runs.map((x) => x.run.session)); return s.size === 1 && isKey([...s][0]) ? [...s][0] : baseRunId(runs.map((x) => x.run.runId)); };

const mins = (ms) => { const s = Math.round(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`; };

// runs: [{ run, dir, remote? }] in the order the journeys were tested; `remote` is what the run's publish marker records
// (lib/publish.mjs readPublish): its folder link is the evidence and `files[<clip>].url` links the clip.
export function buildDraft(runs, { footer } = {}) {
  const first = runs[0].run, key = first.ticket.key;
  const envs = runs.map((x) => ({ ...x.run.env, params: paramsOf(x.run.env) }));
  // What every run shares goes in the header; what differs between journeys (a team, say) is said next to that journey.
  const same = (p) => envs.every((e) => e.params.some((q) => q.label === p.label && q.value === p.value));
  const extra = envs.map((e) => e.params.filter((p) => !same(p)).map((p) => `${p.label}: ${p.value}`).join(", "));
  const names = envs.map((e, i) => `${e.journeyName ?? e.journey ?? ""}${extra[i] ? ` (${extra[i]})` : ""}`); // the column and the line of each journey
  const teamLines = envs.map((e, i) => `${names[i]}${e.journey ? ` (journey ${e.journey})` : ""}`);
  const when = new Date(first.startedAt).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const evidence = runs.map((x) => x.remote?.url).find(Boolean) ?? `not uploaded, the files are in ${tilde(runs[0].dir)}`;
  // Every journey's criteria, as the dashboard lists them (lib/runs.mjs fillAcs): a journey may add its own; the newest wording wins.
  const union = new Map();
  for (const x of [...runs].reverse()) for (const a of x.run.acs ?? []) if (!union.has(a.id)) union.set(a.id, a);
  const ticketAcs = [...union.values()].filter((a) => a.origin !== "proposed").sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  const status = (run, id) => run.acs.find((a) => a.id === id)?.status ?? "NOT_RUN";
  const out = [
    "## runit Summary",
    `- Date: ${when}`,
    `- Run ID: ${sessionOf(runs)}`,
    `- Environment: ${first.env.url ?? first.env.host ?? first.env.name ?? ""}`,
    ...envs[0].params.filter(same).map((p) => `- ${p.label}: ${p.value}`),
    `- Evidence: ${evidence}`,
    "- Journeys:", ...teamLines.map((t) => `    - ${t}`),
    "", "### Acceptance Criterias", "", ...ticketAcs.map((a) => `- ${a.id}: ${a.text}`),
    "", "### Validations", "",
    `| AC | ${names.join(" | ")} |`, `|---|${names.map(() => "---|").join("")}`,
    ...ticketAcs.map((a) => `| ${a.id} | ${runs.map((x) => EMOJI[status(x.run, a.id)] ?? "⚪").join(" | ")} |`),
    "", "#### Recordings",
    ...runs.map((x, i) => {
      const clip = x.run.video?.path;
      if (!clip) return `- ${names[i]}: no clip recorded`;
      // recorded by record-publish.mjs once the clip is uploaded; a clip recorded without its own link is in the run's evidence folder
      const held = x.remote?.files?.[baseName(clip)], url = held?.url ?? (held ? x.remote.url : undefined);
      return url ? `- [${names[i]}](${url})` : `- ${names[i]}: ${tilde(join(x.dir, clip))}`;
    }),
  ];
  const block = (title, wanted) => {
    const lines = [];
    for (const a of ticketAcs) {
      const per = runs.filter((x) => (x.run.acs ?? []).find((y) => y.id === a.id)?.status === wanted);
      if (!per.length) continue;
      lines.push(`- ${a.id}`);
      for (const x of per) {
        const who = names[runs.indexOf(x)];
        const ac = x.run.acs.find((y) => y.id === a.id);
        lines.push(`    - ${per.length === runs.length && runs.length > 1 ? "all journeys" : who}: ${ac.reason ?? ""}`);
        for (const s of ac.steps ?? []) if (s.screenshot) lines.push(`        - ${s.screenshot}`);
      }
    }
    return lines.length ? ["", `#### ${title}`, ...lines] : [];
  };
  out.push(...block("Blockers", "BLOCKED"), ...block("Bugs", "FAIL"));
  const qs = runs.flatMap((x) => x.run.questions ?? []);
  if (qs.length) out.push("", "#### Questions", ...qs.map((q, i) => `- Q${i + 1}: ${q.text}${q.relatedAc ? ` (${q.relatedAc})` : ""}${q.severity === "FYI" ? " [FYI]" : ""}`));
  // finishedAt is optional: without the end of every journey the testing time is not known, so it is not guessed.
  const ends = runs.map((x) => Date.parse(x.run.finishedAt ?? "")), start = Math.min(...runs.map((x) => Date.parse(x.run.startedAt)));
  const took = ends.every(Number.isFinite) && Number.isFinite(start) ? `This run took ${mins(Math.max(...ends) - start)} of browser testing` : "The browser testing time was not recorded";
  out.push("", "####", footer ?? `${took}; tokens and model not measured (run scripts/effort.mjs and pass --footer to replace this line)`);
  return { key, base: sessionOf(runs), text: out.join("\n") + "\n" };
}

// run.json files of one run (one per journey) -> the summary file next to them. Never posts anything; a file already there is replaced
// only when `overwrite` is set (the dashboard never sets it: an edited summary must not be lost).
export function writeSummary(files, { footer, out, overwrite = true } = {}) {
  const runs = files.map((f) => {
    const dir = dirname(resolve(f)), run = JSON.parse(readFileSync(f, "utf8"));
    const pf = join(dir, `${run.runId}-publish.json`);
    return { run, dir, remote: existsSync(pf) ? readPublish(pf)?.remote : undefined };
  }).sort((a, b) => String(a.run.startedAt).localeCompare(String(b.run.startedAt)));
  const d = buildDraft(runs, { footer });
  const path = out ?? join(runs[0].dir, `${d.base}-summary.md`);
  if (!overwrite && existsSync(path) && readFileSync(path, "utf8").trim()) throw new Error("a summary for these runs already exists; open it to read or edit it");
  writeFileSync(path, d.text);
  return { path, base: d.base, key: d.key };
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i > -1 ? args[i + 1] : null; };
  const files = args.filter((a, i) => a.endsWith(".json") && args[i - 1] !== "--footer" && args[i - 1] !== "--out");
  if (!files.length) { console.error('usage: summary.mjs <run.json>... [--footer "<line>"] [--out <file>]'); process.exit(2); }
  const { path } = writeSummary(files, { footer: opt("--footer"), out: opt("--out") });
  console.log(`draft written to ${path} (not posted)`);
}
