#!/usr/bin/env node
// Validates a test run.json and enforces the verdict rules:
//  - PASS needs at least one concrete assertion (locator, expected, observed) and no failed assertion.
//  - FAIL / BLOCKED need a step with a screenshot.
//  - env.params is the list of what the cassette asked for ({ label, value }: team, project, locale... whatever it declares); the run itself knows only the ticket, the environment and the journey.
//  - proposed ACs are never judged; exploratory runs never produce PASS or FAIL.
//  - warnings (never failures): a recorded clip with no timestamped step has no markers in runit or in the clip tags;
//    a clip or screenshot not named after the run id can be mixed up with another run's files of the same ticket.
// Usage: validate-run.mjs <run.json> [--downgrade]   (--downgrade rewrites invalid PASS to UNVERIFIABLE)
import { NAME as CASSETTE_NAME } from "../../../lib/cassette.mjs";
import { httpsUrl, PROVIDER } from "../../../lib/url.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { readConfig } from "../../../lib/config.mjs";
import { isMain } from "../../../lib/is-main.mjs";
import { baseName } from "../../../lib/platform.mjs";

const STATUSES = ["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"];
// The one AC id format: the journey letter, then a number. A journey is a team (or teams that share one); see references/extract-acs.md.
// The runit panel joins a ticket's runs by id and groups by the letter, so every agent must write exactly this.
const AC_ID = /^[A-Z][1-9]\d*$/; // <journey letter><number>: A1, A2, B1, ...
const ORIGINS = ["ticket", "approved", "proposed"];
const MODES = ["verification", "exploratory"];
const SEVERITIES = ["blocker", "likely-bug", "question", "FYI"];

const filled = (v) => typeof v === "string" && v.trim() !== "";

// Every clip and screenshot a run names (raw, as stored).
const fileRefs = (run) => [run?.video?.path, ...(run?.acs ?? []).flatMap((a) => (a.steps ?? []).map((s) => s.screenshot)), ...(run?.questions ?? []).map((q) => q.screenshot)].filter(filled);

// `ticketLink`: the run was read from a ticket system, so it must say where (ticket.url) and what the system is (ticket.provider).
// It is false only when the runner has no ticket system (the acceptance criteria came from text).
export function validateRun(run, { ticketLink = false } = {}) {
  const errors = [];
  const fail = (path, msg) => errors.push(`${path}: ${msg}`);

  for (const k of ["runId", "mode", "startedAt", "runner", "harness"]) {
    if (!filled(run?.[k])) fail(k, "required string");
  }
  if (run?.session !== undefined && !filled(run.session)) fail("session", "must be a non-empty string: the id all the journeys of one testing session share");
  if (!MODES.includes(run?.mode)) fail("mode", `must be one of ${MODES.join(", ")}`);
  if (!filled(run?.ticket?.key)) fail("ticket.key", "required");
  if (!filled(run?.env?.url)) fail("env.url", "required");
  const params = run?.env?.params;
  if (!Array.isArray(params) || params.length > 8) fail("env.params", "must be an array of at most 8 { label, value } (an empty one when the cassette asks for nothing)");
  else params.forEach((x, i) => { if (!filled(x?.label) || !filled(x?.value) || x.label.length > 40 || x.value.length > 120 || /[\u0000-\u001f<>]/.test(x.label + x.value)) fail(`env.params[${i}]`, "needs a label (at most 40 characters) and a value (at most 120), plain text"); });
  if (Array.isArray(params) && new Set(params.map((x) => x?.label)).size !== params.length) fail("env.params", "a label appears twice");
  const str = (v) => typeof v === "string";
  if (run?.env?.cassette != null && !(str(run.env.cassette) && CASSETTE_NAME.test(run.env.cassette))) fail("env.cassette", "must be the name of the cassette used (lowercase letters, digits and \"-\") or left out");
  if (run?.ticket?.url != null && !(str(run.ticket.url) && httpsUrl(run.ticket.url))) fail("ticket.url", "must be an https link or left out");
  if (run?.ticket?.provider != null && !(str(run.ticket.provider) && PROVIDER.test(run.ticket.provider))) fail("ticket.provider", "must be a short plain name of the ticket system or left out");
  if (ticketLink) for (const k of ["url", "provider"]) if (!filled(run?.ticket?.[k])) fail(`ticket.${k}`, k === "url" ? "required: the ticket's https link, so the dashboard can link to it" : "required: what the ticket system is called (for example the product's name), so the dashboard shows its icon");
  // Real times only: a placeholder that lies after the run, or before it started, is a wrong record.
  const started = Date.parse(run?.startedAt);
  if (filled(run?.startedAt) && Number.isNaN(started)) fail("startedAt", "must be an ISO date-time");
  if (run?.finishedAt != null) {
    const finished = Date.parse(run.finishedAt);
    if (Number.isNaN(finished)) fail("finishedAt", "must be an ISO date-time");
    else if (!Number.isNaN(started) && finished < started) fail("finishedAt", "is before startedAt");
    else if (finished > Date.now() + 5 * 60 * 1000) fail("finishedAt", "is in the future; use the real end of the recording");
  }
  if (!Number.isNaN(started) && started > Date.now() + 5 * 60 * 1000) fail("startedAt", "is in the future; use the real start of the recording");
  if (!Array.isArray(run?.acs)) fail("acs", "must be an array");
  const acs = Array.isArray(run?.acs) ? run.acs : [];
  const ids = new Set();
  // Every run covers one journey (the letter of its ACs' ids). Other journeys' ACs stay in the file but are not this run's to run.
  const journey = run?.env?.journey;
  if (!/^[A-Z]$/.test(journey ?? "")) fail("env.journey", "required: the one capital letter of the journey this run covers (A, B, ...)");
  // What the letter means, in the runner's words. Optional for older runs (warnRun asks for it), but when present it is one short line.
  const jn = run?.env?.journeyName;
  if (jn !== undefined && (typeof jn !== "string" || !jn.trim() || jn.length > 32 || /[\r\n\u0000-\u001f<>]/.test(jn))) fail("env.journeyName", "must be a short name in plain text (at most 32 characters, no `<` or `>`): what the journey is, in the runner's words, for example Store manager");
  // Older runs of this ticket that this one replaces (a draft or renamed team, a first attempt): run ids, never its own.
  const rep = run?.env?.replaces;
  if (rep !== undefined && (!Array.isArray(rep) || !rep.length || rep.some((id) => !filled(id) || id === run?.runId))) fail("env.replaces", "must be a non-empty array of the run ids of older runs this run replaces (not its own id)");

  acs.forEach((ac, i) => {
    const p = `acs[${i}]`;
    if (!filled(ac.id)) fail(`${p}.id`, "required");
    else if (!AC_ID.test(ac.id)) fail(`${p}.id`, `"${ac.id}" must be <journey letter><number> (A1, A2, B1, ...)`);
    else if (ids.has(ac.id)) fail(`${p}.id`, `duplicate ${ac.id}`);
    else ids.add(ac.id);
    if (AC_ID.test(ac.id ?? "") && /^[A-Z]$/.test(journey ?? "") && ac.id[0] !== journey && ac.status !== "NOT_RUN") fail(`${p}.status`, `${ac.id} belongs to journey ${ac.id[0]}, not this team's ${journey}: leave it NOT_RUN (not applicable)`);
    if (!ORIGINS.includes(ac.origin)) fail(`${p}.origin`, `must be one of ${ORIGINS.join(", ")}`);
    if (!STATUSES.includes(ac.status)) fail(`${p}.status`, `must be one of ${STATUSES.join(", ")}`);
    if (!filled(ac.text)) fail(`${p}.text`, "required");
    if (ac.origin === "ticket" && !filled(ac.sourceQuote)) fail(`${p}.sourceQuote`, "ticket ACs need a verbatim quote");
    if (typeof ac.confidence !== "number" || ac.confidence < 0 || ac.confidence > 1) fail(`${p}.confidence`, "number 0..1");

    const steps = Array.isArray(ac.steps) ? ac.steps : [];
    // Optional fields the app-structure graph learns from.
    steps.forEach((s, j) => {
      for (const k of ["page", "target", "quirk", "flowStep"]) {
        if (s[k] != null && typeof s[k] !== "string") fail(`${p}.steps[${j}].${k}`, "must be a string");
      }
      if (s.page) {
        try {
          new URL(s.page);
        } catch {
          fail(`${p}.steps[${j}].page`, "must be a full URL");
        }
      }
    });
    const judged = ac.status === "PASS" || ac.status === "FAIL";
    if (ac.origin === "proposed" && ac.status !== "NOT_RUN") fail(`${p}.status`, "proposed ACs are never judged (use NOT_RUN)");
    if (run?.mode === "exploratory" && judged) fail(`${p}.status`, "exploratory runs give no PASS or FAIL");

    if (ac.status === "PASS") {
      const asserted = steps.filter((s) => s.assertion);
      const concrete = asserted.every(
        (s) => filled(s.assertion.locator) && filled(s.assertion.expected) && filled(s.assertion.observed),
      );
      if (asserted.length === 0) fail(`${p}.status`, "PASS needs at least one step with an assertion");
      else if (!concrete) fail(`${p}.status`, "PASS assertions need locator, expected and observed");
      if (asserted.some((s) => s.assertion.passed !== true)) fail(`${p}.status`, "PASS has a failed assertion");
    }
    if ((ac.status === "FAIL" || ac.status === "BLOCKED") && !steps.some((s) => filled(s.screenshot))) {
      fail(`${p}.status`, `${ac.status} needs a step with a screenshot`);
    }
    if (!filled(ac.reason) && ac.status !== "NOT_RUN") fail(`${p}.reason`, "status needs a reason");
  });

  (run?.questions ?? []).forEach((q, i) => {
    const p = `questions[${i}]`;
    if (!SEVERITIES.includes(q.severity)) fail(`${p}.severity`, `must be one of ${SEVERITIES.join(", ")}`);
    if (!filled(q.text)) fail(`${p}.text`, "required");
    if (q.relatedAc && !ids.has(q.relatedAc)) fail(`${p}.relatedAc`, `unknown AC ${q.relatedAc}`);
  });
  return errors;
}

// Things that do not make the run invalid but leave the evidence weaker. Returns messages.
export function warnRun(run) {
  const clipped = filled(run?.video?.path);
  const stamped = [...(run?.acs ?? []).flatMap((a) => a.steps ?? []), ...(run?.questions ?? [])].some((x) => filled(x.videoTimestamp));
  const out = [];
  if (!filled(run?.env?.journeyName)) out.push(`env.journeyName is missing: add a short name for journey ${run?.env?.journey ?? ""} in the runner's words (two to four words, for example "Store manager"), so runit can use it as the journey's label`);
  if (!filled(run?.session)) out.push("session is missing: give every journey of this go the same session (the base run id), so the dashboard groups them as one run");
  if (clipped && !stamped) out.push("a clip is recorded but no step has a videoTimestamp, so runit and the clip tags will show no markers (copy each step's `at` from the flow result, see apply-flow-times.mjs)");
  const files = fileRefs(run).map(baseName);
  // Stored data names files; a path differs per machine and per OS (runit reads the last segment, so it still works).
  const pathy = [...new Set(fileRefs(run).filter((f) => /[\\/]/.test(f) || f.startsWith("~")))];
  if (pathy.length) out.push(`clip and screenshot entries should be bare file names, not paths: ${pathy.slice(0, 3).join(", ")}`);
  const stray = [...new Set(files.filter((f) => !f.startsWith(`${run.runId}-`) && !f.startsWith(`${run.runId}.`)))];
  if (filled(run?.runId) && stray.length) out.push(`clip and screenshot files should be named after the run id (${run.runId}-...), or a re-run of this ticket can mix them up: ${stray.slice(0, 3).join(", ")}${stray.length > 3 ? ", ..." : ""}`);
  return out;
}

// Rewrites PASS verdicts that fail validation to UNVERIFIABLE. Returns the ids changed.
export function downgradeInvalidPasses(run) {
  const changed = [];
  for (const ac of run.acs ?? []) {
    if (ac.status !== "PASS") continue;
    const probe = { ...run, acs: [ac], questions: [] };
    if (validateRun(probe).some((e) => e.includes(".status"))) {
      ac.status = "UNVERIFIABLE";
      ac.reason = `Downgraded from PASS: no concrete passing assertion. ${ac.reason ?? ""}`.trim();
      changed.push(ac.id);
    }
  }
  return changed;
}

if (isMain(import.meta.url)) {
  const [file, flag] = process.argv.slice(2);
  if (!file) {
    console.error("usage: validate-run.mjs <run.json> [--downgrade]");
    process.exit(2);
  }
  const run = JSON.parse(readFileSync(file, "utf8"));
  if (flag === "--downgrade") {
    const changed = downgradeInvalidPasses(run);
    if (changed.length) writeFileSync(file, JSON.stringify(run, null, 2) + "\n");
    if (changed.length) console.log(`downgraded: ${changed.join(", ")}`);
  }
  const errors = validateRun(run, { ticketLink: readConfig()?.ticketing?.kind !== "none" });
  if (errors.length) {
    console.error(errors.map((e) => `- ${e}`).join("\n"));
    process.exit(1);
  }
  for (const w of warnRun(run)) console.error(`warning: ${w}`);
  console.log("run.json valid");
}
