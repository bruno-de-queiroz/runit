import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { runsOfFolder, journeyClips, findShot, fillAcs, orderRuns } from "../lib/runs.mjs";
import { paramsOf } from "../lib/run-file.mjs";
import { loadLocal } from "../lib/listing.mjs";
import { createPanel } from "../panel/server.ts";

const run = readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8");
const baseRun = () => { const b = JSON.parse(run); delete b.session; return b; }; // a run without a session joins the one before it when it starts within 30 minutes of its end
// One journey of a run: its name (the team here) and the cassette's Project, as the agent writes them.
const asJourney = (r, team, project = "p") => { r.env.journeyName = team; r.env.params = [{ label: "Team", value: team }, { label: "Project", value: project }]; return r; };

// A ticket store on disk, the way `~/.runit/tickets` looks: { KEY: { fileName: body } }. Real files, read by the real loader.
function store(tickets) {
  const root = mkdtempSync(join(tmpdir(), "runit-panel-"));
  for (const [key, files] of Object.entries(tickets)) {
    mkdirSync(join(root, key));
    for (const [name, body] of Object.entries(files)) writeFileSync(join(root, key, name), body);
  }
  return root;
}
const clip = "BINARYDATA";

test("only <runId>-run.json files are run files: the older names are not read", async () => {
  const root = store({ "TKT-262": { "TKT-262-20261210-store-b-manager.run.json": run, "run-store-b.json": run, "notes.json": "{}" } });
  const { runs } = await loadLocal(root);
  assert.equal(runs[0].runs.length, 0);
});

test("run files named <runId>-run.json are recognised, with the slug taken from the rest of the name", async () => {
  const root = store({ "TKT-300": { "TKT-300-restart-south-administrators-run.json": run, "notes-run.txt": "x" } });
  const { runs } = await loadLocal(root);
  assert.equal(runs[0].runs.length, 1);
  assert.equal(runs[0].runs[0].slug, "TKT-300-restart-south-administrators");
});

test("a run has one clip: the file its run.json names, else the one named after its run id", () => {
  const named = { video: { path: "clips/a.webm" } };
  const files = [{ id: "1", name: "a.webm" }, { id: "2", name: "b-take2.webm" }, { id: "3", name: "zzz.webm" }];
  assert.deepEqual(journeyClips(named, files).map((c) => c.name), ["a.webm"]);
  assert.deepEqual(journeyClips({ video: { path: "clips/a.webm", takes: [{ path: "clips/b-take2.webm", take: "2" }] } }, files).map((c) => c.name), ["a.webm"]); // an old run's extra takes are not listed
  assert.equal(journeyClips({}, files).length, 0); // no references and no run id: nothing is guessed
});

test("clips named with the run id belong to that run only", () => {
  const files = [
    { id: "1", name: "20261201-0900-aa11.webm" }, { id: "2", name: "20261201-0900-aa11-take2.webm" }, // a stray extra clip is not the run's
    { id: "3", name: "20261207-1432-ab12.webm" }, { id: "4", name: "example-team.webm" },
  ];
  const names = (runId) => journeyClips({ runId }, files).map((c) => c.name);
  assert.deepEqual(names("20261201-0900-aa11"), ["20261201-0900-aa11.webm"]);
  assert.deepEqual(names("20261207-1432-ab12"), ["20261207-1432-ab12.webm"]);
  assert.deepEqual(names("20261209-0000-zz99"), []);
});

test("a screenshot name resolves exactly, then by run id, then by suffix", () => {
  const imgs = [{ name: "R1-Q1.png", id: "a" }, { name: "Q1.png", id: "b" }];
  assert.equal(findShot("Q1.png", imgs).id, "b");
  assert.equal(findShot("Q1.png", [imgs[0]], "R1").id, "a");
  assert.equal(findShot("evidence/Q1.png", imgs).id, "b");
  assert.equal(findShot("nope.png", imgs), null);
});

test("a screenshot is found under its run id, and the loose match never takes another run's file", () => {
  const imgs = [{ name: "R1-Q1.png", id: "r1" }, { name: "R2-Q1.png", id: "r2" }, { name: "R1-AC-1.png", id: "ac" }];
  assert.equal(findShot("Q1.png", imgs, "R2", ["R1"]).id, "r2"); // unprefixed name in run.json -> "<runId>-Q1.png"
  assert.equal(findShot("R1-Q1.png", imgs, "R1", ["R2"]).id, "r1"); // exact
  assert.equal(findShot("AC-1.png", [imgs[1], imgs[2]], "R2", ["R1"]), null); // ends with the name, but it is R1's
  assert.equal(findShot("AC-1.png", [imgs[2]], "R9", []).id, "ac"); // nobody else owns it
});

test("the local store lists KEY folders newest first, summarizes runs, and ignores stray files", async () => {
  const root = store({
    "PJM-123": { "20261207-1432-ab12-run.json": run, "20261207-1432-ab12.webm": clip, "other-team.webm": clip, "20261207-1432-ab12-Q1.png": clip, "stray.txt": "x" },
    "SC-1": {},
  });
  const { runs, media } = await loadLocal(root);
  assert.deepEqual(runs.map((k) => k.key).sort(), ["PJM-123", "SC-1"]);
  const k = runs.find((x) => x.key === "PJM-123"), r = k.runs[0];
  assert.equal(r.slug, "20261207-1432-ab12");
  assert.equal(r.env.journeyName, "Example journey"); assert.deepEqual(r.env.params, [{ label: "Team", value: "example-team" }, { label: "Project", value: "example-project" }, { label: "Locale", value: "en" }]);
  assert.equal(r.env.host, "localhost:3001");
  assert.equal(r.counts.PASS, 1);
  assert.equal(r.clips.length, 1); // the run id's own clip; other-team.webm is nobody's
  assert.ok(media.has(r.shots["20261207-1432-ab12-Q1.png"]));
  assert.equal(r.questions[0].screenshot, "20261207-1432-ab12-Q1.png");
  assert.deepEqual(r.acs[0].shots, ["20261207-1432-ab12-A1_step-1.png"]);
  assert.equal(runs.find((x) => x.key === "SC-1").runs.length, 0);
  assert.ok([...media.values()].every((m) => !m.name.endsWith(".txt") && !m.name.endsWith(".json")));
});

test("several runs of one journey: newest first, and only the newest of that journey is current", async () => {
  const newer = JSON.parse(run);
  const older = { ...newer, runId: "20261201-0900-aa11", startedAt: "2026-12-01T09:00:00Z", finishedAt: "2026-12-01T09:10:00Z" };
  const root = store({ "PJM-123": { "20261201-0900-aa11-run.json": JSON.stringify(older), "20261207-1432-ab12-run.json": JSON.stringify(newer) } });
  const [first, second] = (await loadLocal(root)).runs[0].runs;
  assert.equal(first.runId, newer.runId);
  assert.equal(second.runId, older.runId);
  assert.deepEqual([first.current, second.current], [true, false]);
});

test("the newest result of each journey + parameters combination is current; a run is one testing session, newest first", async () => {
  const base = baseRun();
  const mk = (runId, team, startedAt) => JSON.stringify(asJourney({ ...base, env: { ...base.env }, runId, session: runId.split("-")[0], startedAt, finishedAt: startedAt }, team));
  const root = store({ "PJM-1": {
    "R1-a-run.json": mk("R1-a", "team-a", "2026-12-01T09:00:00Z"), "R1-b-run.json": mk("R1-b", "team-b", "2026-12-01T09:20:00Z"),
    "R2-a-run.json": mk("R2-a", "team-a", "2026-12-05T09:00:00Z"), "R0-c-run.json": mk("R0-c", "team-c", "2026-11-01T09:00:00Z"),
  } });
  const { runs } = await loadLocal(root);
  assert.deepEqual(runs[0].runs.map((r) => [r.runId, r.group, r.current]), [["R2-a", "0", true], ["R1-b", "1", true], ["R1-a", "1", false], ["R0-c", "2", true]]); // R1 held two journeys; R2 re-ran one of them
});

test("every run lists the ticket's whole criteria; the ones it has no verdict for are NOT_RUN and marked absent", () => {
  const ac = (id, status, text = `text ${id}`) => ({ id, text, status, reason: "r", sourceQuote: `q ${id}`, steps: 1, shots: [] });
  const mk = (team, acs) => ({ env: asJourney({ env: {} }, team).env, acs, shots: {} });
  const runs = [mk("a", [ac("AC-5", "PASS", "new wording")]), mk("b", [ac("AC-10", "PASS"), ac("AC-2", "FAIL"), ac("AC-5", "PASS", "old wording")]), mk("c", [ac("AC-1", "PASS")])];
  fillAcs(runs);
  assert.deepEqual(runs[0].acs.map((a) => a.id), ["AC-1", "AC-2", "AC-5", "AC-10"]);
  assert.deepEqual(runs[1].acs.map((a) => a.id), ["AC-1", "AC-2", "AC-5", "AC-10"]);
  const added = runs[0].acs.find((a) => a.id === "AC-2"); // another team's verdict is never carried over
  assert.deepEqual([added.status, added.absent, added.carried, added.text, added.sourceQuote], ["NOT_RUN", true, undefined, "text AC-2", "q AC-2"]);
  assert.equal(runs[0].acs.find((a) => a.id === "AC-5").text, "new wording");
  assert.equal(runs[1].acs.find((a) => a.id === "AC-2").absent, undefined);
  assert.equal(runs[1].acs.find((a) => a.id === "AC-5").text, "old wording");
  assert.deepEqual(runs[0].counts, { PASS: 1, FAIL: 0, BLOCKED: 0, UNVERIFIABLE: 0, NOT_RUN: 0 }); // absent ones are not counted
});

test("a later run that covers one criterion keeps the newest real verdict of earlier runs of the same team and project", () => {
  const ac = (id, status, shots = []) => ({ id, text: `t ${id}`, status, reason: `why ${id}`, sourceQuote: "", steps: 1, shots });
  const mk = (startedAt, team, project, acs, shots = {}) => ({ startedAt, env: asJourney({ env: {} }, team, project).env, acs, shots });
  const runs = [ // newest first, as orderRuns leaves them
    mk("T3", "admin", "north", [ac("AC-2", "PASS")]),
    mk("T2", "admin", "north", [ac("AC-3", "NOT_RUN"), ac("AC-4", "PASS"), ac("AC-6", "FAIL", ["x.png"])], { "x.png": "shot-1" }),
    mk("T1", "admin", "north", [ac("AC-1", "UNVERIFIABLE"), ac("AC-2", "NOT_RUN"), ac("AC-4", "BLOCKED")]),
    mk("T2", "admin", "south", [ac("AC-4", "BLOCKED")]), // another project: never mixed in
  ];
  fillAcs(runs);
  const [latest, , , south] = runs;
  const view = (r) => r.acs.map((a) => `${a.id}:${a.absent ? "-" : a.status}${a.carried ? "*" : ""}`).join(" ");
  assert.equal(view(latest), "AC-1:UNVERIFIABLE* AC-2:PASS AC-3:- AC-4:PASS* AC-6:FAIL*"); // AC-4 from T2, not the older T1
  assert.equal(latest.acs.find((a) => a.id === "AC-4").fromAt, "T2");
  assert.equal(latest.shots["x.png"], "shot-1"); // the carried criterion's screenshot is reachable from this run
  assert.deepEqual(latest.counts, { PASS: 2, FAIL: 1, BLOCKED: 0, UNVERIFIABLE: 1, NOT_RUN: 0 });
  assert.equal(view(south), "AC-1:- AC-2:- AC-3:- AC-4:BLOCKED AC-6:-");
});

test("a folder with an unreadable run file is reported, the rest still load", async () => {
  const root = store({ "SC-2": { "R1-run.json": "{not json" }, "PJM-123": { "20261207-1432-ab12-run.json": run } });
  const { runs } = await loadLocal(root);
  assert.ok(runs.find((k) => k.key === "SC-2").error);
  assert.equal(runs.find((k) => k.key === "PJM-123").runs.length, 1);
});

test("server: /api/active reports the marker, or null", async () => {
  const mk = (active) => createPanel({ loadLocalRuns: async () => ({ runs: [], media: new Map() }), active });
  for (const [a, expected] of [[() => ({ key: "SC-1", phase: "testing" }), { key: "SC-1", phase: "testing" }], [() => null, null]]) {
    const srv = mk(a); srv.listen(0, "127.0.0.1"); await once(srv, "listening");
    try { assert.deepEqual((await (await fetch(`http://127.0.0.1:${srv.address().port}/api/active`)).json()).active, expected); } finally { srv.close(); }
  }
});

test("an AC of another journey is listed but marked not applicable, and is never counted or carried over", () => {
  const base = baseRun();
  const mkRun = (runId, team, journey) => {
    const r = structuredClone(base); r.runId = runId; asJourney(r, team); r.env.journey = journey;
    r.acs = [{ ...r.acs[0], id: "A1", status: journey === "A" ? "PASS" : "NOT_RUN" }, { ...r.acs[0], id: "B1", status: journey === "B" ? "FAIL" : "NOT_RUN" }];
    return r;
  };
  const files = [{ id: "a", name: "RA-run.json", mimeType: "application/json" }, { id: "b", name: "RB-run.json", mimeType: "application/json" }];
  const bodies = { a: mkRun("RA", "store-team", "A"), b: mkRun("RB", "admin-team", "B") };
  return runsOfFolder("K-1", files, async (f) => bodies[f.id]).then((runs) => {
    const a = runs.find((r) => r.runId === "RA"), b = runs.find((r) => r.runId === "RB");
    assert.deepEqual(a.acs.map((x) => [x.id, x.na ?? false]), [["A1", false], ["B1", true]]);
    assert.deepEqual(b.acs.map((x) => [x.id, x.na ?? false]), [["A1", true], ["B1", false]]);
    assert.equal(a.counts.PASS, 1); assert.equal(a.counts.NOT_RUN, 0); assert.equal(b.counts.FAIL, 1); assert.equal(b.counts.NOT_RUN, 0);
  });
});

test("a run that replaces another turns it into history, so its verdicts stop counting", () => {
  const base = baseRun();
  const mk = (runId, team, at, status, replaces) => {
    const r = structuredClone(base); r.runId = runId; r.startedAt = at; asJourney(r, team); r.env.journey = "A"; if (replaces) r.env.replaces = replaces;
    r.acs = [{ id: "A1", text: "t", status, reason: "r", steps: [] }]; return r;
  };
  const bodies = { f1: mk("R-old", "Draft team", "2026-12-16T10:00:00Z", "FAIL"), f2: mk("R-new", "Real team", "2026-12-17T10:00:00Z", "PASS", ["R-old"]), f3: mk("R-other", "Third team", "2026-12-17T11:00:00Z", "PASS") };
  const files = Object.keys(bodies).map((id) => ({ id, name: `${bodies[id].runId}-run.json`, mimeType: "application/json" }));
  return runsOfFolder("K-1", files, async (f) => bodies[f.id]).then((runs) => {
    const by = Object.fromEntries(runs.map((r) => [r.runId, r]));
    assert.equal(by["R-old"].current, false); assert.equal(by["R-old"].group, "2");
    assert.equal(by["R-new"].current, true); assert.equal(by["R-other"].current, true); // a team that replaces nothing still counts
  });
});

test("runs are ordered by instant, so a replace holds across different UTC offsets", () => {
  const base = baseRun();
  const mk = (runId, team, at, status, replaces) => { const r = structuredClone(base); r.runId = runId; r.startedAt = at; asJourney(r, team); r.env.journey = "A"; if (replaces) r.env.replaces = replaces; r.acs = [{ id: "A1", text: "t", status, reason: "r", steps: [] }]; return r; };
  const bodies = { f1: mk("R-old", "Draft", "2026-12-16T08:00:00+05:00", "FAIL"), f2: mk("R-new", "Real", "2026-12-16T05:00:00Z", "PASS", ["R-old"]) }; // the old run is really 03:00Z
  const files = Object.keys(bodies).map((id) => ({ id, name: `${bodies[id].runId}-run.json`, mimeType: "application/json" }));
  return runsOfFolder("K-1", files, async (f) => bodies[f.id]).then((runs) => assert.deepEqual(runs.filter((r) => r.current).map((r) => r.runId), ["R-new"]));
});

test("a criterion that one project did not run but another did is covered, not left behind; one nobody ran stays not run", () => {
  const base = baseRun();
  const mk = (runId, project, at, a1, a2, a3) => {
    const r = structuredClone(base); r.runId = runId; r.session = "S"; r.startedAt = at; asJourney(r, "T", project); r.env.journey = "A";
    r.acs = [["A1", a1], ["A2", a2], ["A3", a3]].map(([id, status]) => ({ id, text: id, status, reason: "r", steps: [] })); return r;
  };
  const bodies = { f1: mk("R-on", "on", "2026-12-17T10:00:00Z", "PASS", "NOT_RUN", "NOT_RUN"), f2: mk("R-off", "off", "2026-12-17T10:05:00Z", "NOT_RUN", "FAIL", "NOT_RUN") };
  const files = Object.keys(bodies).map((id) => ({ id, name: `${bodies[id].runId}-run.json`, mimeType: "application/json" }));
  return runsOfFolder("K-1", files, async (f) => bodies[f.id]).then((runs) => {
    const by = Object.fromEntries(runs.map((r) => [r.runId, r]));
    assert.deepEqual(by["R-on"].counts, { PASS: 1, FAIL: 0, BLOCKED: 0, UNVERIFIABLE: 0, NOT_RUN: 1 }); // A2 is covered by R-off, A3 nobody ran
    assert.deepEqual(by["R-off"].counts, { PASS: 0, FAIL: 1, BLOCKED: 0, UNVERIFIABLE: 0, NOT_RUN: 1 });
    assert.equal(by["R-on"].acs.find((a) => a.id === "A2").na, true);
    assert.equal(by["R-on"].acs.find((a) => a.id === "A3").na, undefined);
  });
});

// The agent endpoints: who may start a task, that only one runs, and that it can be stopped.
async function agentPanel(runTask) {
  const srv = createPanel({ loadLocalRuns: async () => ({ runs: [], media: new Map() }), config: () => ({}), adapter: () => ({ name: "fake" }), runTask });
  srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  const base = `http://127.0.0.1:${srv.address().port}`;
  const token = (await (await fetch(`${base}/api/active`)).json()).agentToken;
  const post = (body, h = {}) => fetch(`${base}/api/agent`, { method: "POST", body: JSON.stringify(body), headers: { origin: base, "content-type": "application/json", "x-runit-token": token, ...h } });
  return { srv, base, token, post };
}
const req = { type: "summary", params: { key: "SC-1", base: "r" }, confirm: true };

test("agent endpoint: refused without this page's origin, the JSON type, or the token; nothing runs", async () => {
  let ran = 0;
  const { srv, base, token, post } = await agentPanel(async () => { ran++; return { status: "done", message: "ok" }; });
  try {
    for (const h of [{ origin: "http://evil.example" }, { origin: "null" }, { "content-type": "text/plain" }, { "x-runit-token": "nope" }, { "x-runit-token": "" }]) assert.equal((await post(req, h)).status, 403, JSON.stringify(h));
    const noOrigin = await fetch(`${base}/api/agent`, { method: "POST", body: JSON.stringify(req), headers: { "content-type": "application/json" } });
    assert.equal(noOrigin.status, 403);
    // a real foreign Host (fetch drops the header), with every other credential valid
    const foreign = await new Promise((resolve, reject) => {
      const r = httpRequest({ host: "127.0.0.1", port: new URL(base).port, path: "/api/agent", method: "POST", headers: { host: "evil.example", origin: base, "content-type": "application/json", "x-runit-token": token } }, (res) => { res.resume(); resolve(res.statusCode); });
      r.on("error", reject); r.end(JSON.stringify(req));
    });
    assert.equal(foreign, 403);
    assert.equal(ran, 0);
  } finally { srv.close(); }
});

test("agent endpoint: needs confirm, valid JSON and a small body", async () => {
  const { srv, post } = await agentPanel(async () => ({ status: "done", message: "ok" }));
  try {
    assert.equal((await post({ type: "summary", params: {} })).status, 400);
    assert.equal((await post({ type: 5, confirm: true })).status, 400);
    assert.equal((await post({ type: "summary", confirm: true, pad: "x".repeat(20_000) })).status, 413);
    const bad = await post(null); assert.equal(bad.status, 400);
  } finally { srv.close(); }
});

test("agent endpoint: one task at a time, readable, and stoppable", async () => {
  let release;
  const { srv, base, token, post } = await agentPanel((type, params, { signal, onEvent }) => new Promise((resolve) => {
    onEvent({ type: "progress", text: "working" });
    signal.addEventListener("abort", () => resolve({ status: "failed", message: "stopped" }));
    release = () => resolve({ status: "done", message: "fine" });
  }));
  try {
    const first = await post(req); assert.equal(first.status, 202);
    const { task } = await first.json();
    assert.equal((await post(req)).status, 409);
    const seen = (await (await fetch(`${base}/api/agent`)).json()).task;
    assert.equal(seen.state, "running"); assert.deepEqual(seen.events, ["working"]);
    // stopping needs the same credentials as starting
    assert.equal((await fetch(`${base}/api/agent/${task.id}`, { method: "DELETE" })).status, 403);
    assert.equal((await fetch(`${base}/api/agent/nope`, { method: "DELETE", headers: { origin: base, "x-runit-token": token } })).status, 404);
    assert.equal((await fetch(`${base}/api/agent/${task.id}`, { method: "DELETE", headers: { origin: base, "x-runit-token": token } })).status, 200);
    await new Promise((r) => setTimeout(r, 20));
    const done = (await (await fetch(`${base}/api/agent`)).json()).task;
    assert.equal(done.state, "finished"); assert.equal(done.answer.message, "stopped");
    assert.equal((await post(req)).status, 202); release();
  } finally { srv.close(); }
});

test("agent endpoint: an unreadable config ends the task as failed instead of leaving it running", async () => {
  const srv = createPanel({ loadLocalRuns: async () => ({ runs: [], media: new Map() }), config: () => { throw new Error("config.json is not valid JSON"); } });
  srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const token = (await (await fetch(`${base}/api/active`)).json()).agentToken;
    const h = { origin: base, "content-type": "application/json", "x-runit-token": token };
    assert.equal((await fetch(`${base}/api/agent`, { method: "POST", headers: h, body: JSON.stringify(req) })).status, 202);
    await new Promise((r) => setTimeout(r, 20));
    const t = (await (await fetch(`${base}/api/agent`)).json()).task;
    assert.deepEqual([t.state, t.answer.status], ["finished", "failed"]);
    assert.equal((await fetch(`${base}/api/agent`, { method: "POST", headers: h, body: JSON.stringify(req) })).status, 202);
  } finally { srv.close(); }
});

test("agent endpoint: a delete with the right token but another origin is refused", async () => {
  const { srv, base, token } = await agentPanel(async () => ({ status: "done", message: "ok" }));
  try { assert.equal((await fetch(`${base}/api/agent/x`, { method: "DELETE", headers: { origin: "http://evil.example", "x-runit-token": token } })).status, 403); } finally { srv.close(); }
});

test("agent endpoint: a task that throws ends as failed, and the next one may start", async () => {
  let n = 0;
  const { srv, base, post } = await agentPanel(async () => { if (n++ === 0) throw new Error("boom\nat stack"); return { status: "done", message: "ok" }; });
  try {
    assert.equal((await post(req)).status, 202);
    await new Promise((r) => setTimeout(r, 20));
    const t = (await (await fetch(`${base}/api/agent`)).json()).task;
    assert.deepEqual([t.state, t.answer.status, t.answer.message], ["finished", "failed", "boom"]);
    assert.equal((await post(req)).status, 202);
  } finally { srv.close(); }
});

test("settings endpoint: anyone on this machine's page may read; changing needs the origin, JSON and token; a bad value is a 400", async () => {
  let saved = null;
  const srv = createPanel({ loadLocalRuns: async () => ({ runs: [], media: new Map() }), config: () => null, save: async (p) => { saved = p; if (p.model === "-x") throw Object.assign(new Error("the model must be a name"), { field: "model" }); return { ...defaultsForTest(), agent: { model: p.model ?? "haiku", fetchBudgetUsd: 1, postBudgetUsd: 0.1 } }; } });
  srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const token = (await (await fetch(`${base}/api/active`)).json()).agentToken;
    const got = (await (await fetch(`${base}/api/settings`)).json()).settings;
    assert.deepEqual([got.model, got.fetchBudget, got.defaults.model], ["haiku", 1, "haiku"]);
    const put = (body, h = {}) => fetch(`${base}/api/settings`, { method: "PUT", body: JSON.stringify(body), headers: { origin: base, "content-type": "application/json", "x-runit-token": token, ...h } });
    for (const h of [{ origin: "http://evil.example" }, { "content-type": "text/plain" }, { "x-runit-token": "no" }]) assert.equal((await put({ model: "sonnet" }, h)).status, 403, JSON.stringify(h));
    assert.equal((await fetch(`${base}/api/settings`, { method: "PUT", body: "{}", headers: { "content-type": "application/json" } })).status, 403);
    assert.equal(saved, null, "nothing was saved by a refused call");
    const ok = await put({ model: "sonnet" }); assert.equal(ok.status, 200); assert.equal((await ok.json()).settings.model, "sonnet"); assert.deepEqual(saved, { model: "sonnet" });
    const bad = await put({ model: "-x" }); assert.equal(bad.status, 400); assert.match((await bad.json()).error, /model/);
    assert.equal((await (await put({ model: "-x" })).json()).field, "model", "the field comes back with the error");
    assert.equal((await put([1])).status, 400);
    assert.equal((await fetch(`${base}/api/settings`, { method: "DELETE", headers: { origin: base } })).status, 404);
  } finally { srv.close(); }
});
const defaultsForTest = () => ({ allowedHosts: [], titlePrefix: "[DRAFT] " });

test("summary and local deletes: only this page writes, an oversized summary is refused, and each delete gets the listing's answer", async () => {
  const localDir = mkdtempSync(join(tmpdir(), "runit-panel-")), file = join(localDir, "SC-1", "r1-summary.md");
  mkdirSync(join(localDir, "SC-1")); writeFileSync(file, "old");
  const srv = createPanel({ localDir, loadLocalRuns: async () => ({ runs: [], media: new Map() }) });
  srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  const base = `http://127.0.0.1:${srv.address().port}`;
  const put = (body, h = {}) => fetch(`${base}/api/summary/SC-1/r1`, { method: "PUT", body, headers: { "content-type": "text/markdown", ...h } });
  try {
    assert.equal((await put("new", { origin: "http://evil.example" })).status, 403);
    assert.equal((await put("x".repeat(40_001))).status, 413);
    assert.equal(readFileSync(file, "utf8"), "old", "nothing is written by a refused call");
    assert.equal((await put("new")).status, 200); assert.equal(readFileSync(file, "utf8"), "new");
    assert.equal((await fetch(`${base}/api/summary/SC-1/r2`, { method: "PUT", body: "x" })).status, 404, "only a summary the agent wrote");
    assert.equal((await fetch(`${base}/api/local/SC-1`, { method: "DELETE", headers: { origin: "http://evil.example" } })).status, 403);
    assert.equal((await fetch(`${base}/api/local/SC-1`, { method: "DELETE" })).status, 404);
    assert.equal((await fetch(`${base}/api/local/SC-1/r1`, { method: "DELETE" })).status, 404);
  } finally { srv.close(); }
});

test("server: pages are paths (any address without an extension gets the app), files and the api stay exact", async () => {
  const srv = createPanel({ loadLocalRuns: async () => ({ runs: [], media: new Map() }), active: () => null }); srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const home = await (await fetch(`${base}/`)).text();
    for (const p of ["/settings", "/TKT-204", "/TKT-204/abc123", "/a/b/c"]) { const r = await fetch(base + p); assert.equal(r.status, 200, p); assert.equal(await r.text(), home, p); }
    assert.equal((await fetch(`${base}/missing.js`)).status, 404);
    assert.equal((await fetch(`${base}/api/nothing`)).status, 404);
    assert.equal((await fetch(`${base}/media/nothing`)).status, 404);
  } finally { srv.close(); }
});

test("the cassette list is read only and holds no paths: name, version, valid, inputs; match picks by host", async () => {
  const mc = { name: "mc", origin: "user", dir: "/secret/dir", errors: [], header: { version: "1.0.0", match: { hosts: ["mc.*.example.com", 7] }, inputs: { project: { label: "Project", required: true } } } };
  const other = { name: "other", origin: "plugin", dir: "/y", errors: [], header: { version: "2.0.0", match: { hosts: ["mc.*.example.com"] } } };
  const bad = { name: "bad", origin: "plugin", dir: "/x", errors: ["nope"], header: { inputs: { a: {} } } };
  const all = [mc, bad];
  const srv = createPanel({ loadLocalRuns: async () => ({ runs: [], media: new Map() }), cassettes: () => all });
  srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  const base = `http://127.0.0.1:${srv.address().port}`;
  const get = async (p) => (await fetch(`${base}${p}`)).json();
  assert.deepEqual((await get("/api/cassettes")).cassettes, [
    { name: "mc", version: "1.0.0", valid: true, inputs: [{ name: "project", label: "Project", required: true, list: false }] },
    { name: "bad", version: null, valid: false, inputs: [] },
  ]);
  const one = await get("/api/cassettes/match?env=" + encodeURIComponent("https://mc.eu.example.com/p"));
  assert.equal(one.kind, "one"); assert.deepEqual(one.cassettes.map((c) => c.name), ["mc"]);
  assert.equal((await get("/api/cassettes/match?env=" + encodeURIComponent("https://nothing.test"))).kind, "none");
  assert.equal((await get("/api/cassettes/match?env=nonsense")).kind, "none");
  assert.equal((await get("/api/cassettes/match?env=nonsense")).allowed, null); // not an address: nothing to allow
  assert.equal(typeof one.allowed, "boolean");
  all.push(other);
  assert.equal((await get("/api/cassettes/match?env=" + encodeURIComponent("https://mc.eu.example.com/p"))).kind, "tie");
  srv.close();
});

test("a run holds each journey + parameters combination once, whatever the order of its parameters", () => {
  const mk = (at, params) => ({ runId: at, startedAt: at, env: { journeyName: "Store manager", params }, acs: [] });
  const a = [{ label: "Team", value: "t" }, { label: "Project", value: "p" }];
  const runs = orderRuns([mk("2026-12-01T00:00:00Z", a), mk("2026-12-02T00:00:00Z", [...a].reverse())]);
  assert.deepEqual(runs.map((r) => r.current), [true, false]);
  const bare = orderRuns([{ runId: "1", startedAt: "2026-12-01T00:00:00Z", slug: "1", env: { journey: "A", params: [] } }, { runId: "2", startedAt: "2026-12-02T00:00:00Z", slug: "2", env: { journey: "A", params: [] } }]);
  assert.deepEqual(bare.map((r) => r.current), [true, true]); // no journey name (an imported run): each stands alone, never replacing another role's
});

test("a malformed params entry in a run is left out instead of breaking the list", () => {
  assert.deepEqual(paramsOf({ params: [{ label: "A", value: "b" }, { label: "X", value: 3 }, null] }), [{ label: "A", value: "b" }]);
  assert.deepEqual(paramsOf(undefined), []);
});

test("runs that name no session are grouped by time: back to back is one session, a later start is another", () => {
  const mk = (id, startedAt, finishedAt, session) => ({ runId: id, slug: id, startedAt, finishedAt, session, env: { journeyName: id, params: [] }, acs: [] });
  const runs = orderRuns([
    mk("a", "2026-12-16T16:22:00Z", "2026-12-16T16:23:00Z"), mk("b", "2026-12-16T16:24:00Z", "2026-12-16T16:25:00Z"),
    mk("c", "2026-12-16T17:01:00Z", "2026-12-16T17:02:00Z"), mk("d", "2026-12-17T09:00:00Z", "2026-12-17T09:01:00Z", "S"),
  ]);
  assert.deepEqual(Object.fromEntries(runs.map((r) => [r.runId, r.group])), { d: "0", c: "1", b: "2", a: "2" });
});

test("a null env.cassette in a run file does not reach the panel", () => {
  const f = { id: "f", name: "R-run.json", mimeType: "application/json" };
  const body = { ...baseRun(), runId: "R" }; body.env.cassette = null;
  return runsOfFolder("K-1", [f], async () => body).then(([r]) => assert.equal(r.env.cassette, undefined));
});

test("a criterion another current run covered is not left behind, across sessions too", async () => {
  const mk = (runId, session, at, a1, a2, name) => { const r = baseRun(); Object.assign(r, { runId, session, startedAt: at }); r.env.journey = "A"; r.env.journeyName = name; r.env.params = []; r.acs = [["A1", a1], ["A2", a2]].map(([id, status]) => ({ id, text: id, status, reason: "r", steps: [] })); return r; };
  const bodies = { f1: mk("R1", "S1", "2026-12-01T10:00:00Z", "PASS", "NOT_RUN", "Admin"), f2: mk("R2", "S2", "2026-12-05T10:00:00Z", "NOT_RUN", "FAIL", "Viewer") };
  const files = Object.keys(bodies).map((id) => ({ id, name: `${bodies[id].runId}-run.json`, mimeType: "application/json" }));
  const runs = await runsOfFolder("K-1", files, async (f) => bodies[f.id]);
  assert.deepEqual(Object.fromEntries(runs.map((r) => [r.runId, r.counts.NOT_RUN])), { R1: 0, R2: 0 });
});
