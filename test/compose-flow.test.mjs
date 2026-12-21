import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Script } from "node:vm";
import { fileURLToPath } from "node:url";
import { flowShapeErrors, inspectCassette, lintFlowHelpers, pluginCassettes, SECTIONS } from "../lib/cassette.mjs";
import { compose, opNames } from "../skills/play/scripts/compose-flow.mjs";
import { FLOW_MARKER } from "../skills/play/scripts/guard-recording.mjs";

const CORE = readFileSync(fileURLToPath(new URL("../skills/play/scripts/flow-helpers.js", import.meta.url)), "utf8");
const GOLDEN_CORE = ["chapter", "click", "fill", "press", "verify", "hold", "goto", "delay", "undelay", "wait", "record", "stopRecord"];

const FLOW = `// fixture cassette
(h) => {
  const { page, wait } = h;
  const ops = {
    ping: async ({ n }) => { await wait(1); return { pong: n, url: page.url() }; },
    mark: async () => ({ marked: true }),
  };
  return { ops, checks: ['mark'], loadWaitMs: 1234 };
}
`;
function fixture(flow = FLOW, name = "acme") {
  const d = join(mkdtempSync(join(tmpdir(), "runit-cf-")), name);
  mkdirSync(d);
  writeFileSync(join(d, "cassette.json"), JSON.stringify({ cassette: name, client: name, summary: "s", version: "1.0.0", match: { hosts: ["app.acme.example.com"] } }));
  writeFileSync(join(d, "cassette.md"), SECTIONS.map((s) => `## ${s}\nx\n`).join("\n"));
  if (flow !== null) writeFileSync(join(d, "flowHelpers.js"), flow);
  return inspectCassette(d);
}

// Runs a composed flow text against a stub page and returns the flow's result and what the page was asked to wait.
async function play(text, steps) {
  const waits = [];
  const page = { waitForTimeout: async (ms) => { waits.push(ms); }, goto: async () => {}, url: () => "https://app.example.com/x" };
  const fn = (0, eval)(text.replace(/const STEPS = \[[\s\S]*?\n {2}\];/, `const STEPS = ${JSON.stringify(steps)};`));
  return { out: await fn(page), waits };
}

test("the core flow has only generic ops, carries the guard's marker, and is unchanged without a cassette", () => {
  assert.deepEqual(compose(CORE).core, GOLDEN_CORE);
  assert.equal(compose(CORE).text, CORE);
  assert.ok(CORE.includes(FLOW_MARKER));
  assert.ok(!/team|locale|sidebar|merchant/i.test(CORE.split("async (page) =>")[1]), "no client knowledge in the core");
});

test("a cassette's ops join the flow, its checks and load wait apply, and the flow still runs", async () => {
  const r = compose(CORE, fixture());
  assert.deepEqual([r.core, r.cassette, r.checks], [GOLDEN_CORE, ["ping", "mark"], ["mark"]]);
  assert.ok(r.text.includes(FLOW_MARKER) && r.text.includes("/*cassette:begin*/"));
  const { out, waits } = await play(r.text, [{ op: "goto", path: "/p" }, { op: "ping", n: 7 }, { op: "mark" }]);
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.results.map((x) => x.op), ["goto", "ping", "mark"]);
  assert.equal(out.results[1].pong, 7);
  assert.ok(waits.includes(1234), "goto waited the cassette's load time");
  const generic = await play(CORE, [{ op: "goto", path: "/p" }]);
  assert.ok(generic.waits.includes(7000));
  assert.match((await play(r.text, [{ op: "nope" }])).out.errors[0].error, /unknown op nope/);
});

test("a cassette op may not replace a core op, and a missing or invalid cassette is refused", async () => {
  const shadow = fixture("(h) => ({ ops: { click: async () => ({}) }, checks: [], loadWaitMs: 1 })\n");
  await assert.rejects(play(compose(CORE, shadow).text, []), /would replace a core op/);
  assert.throws(() => compose(CORE, fixture("not a flow")), /not valid/);
  assert.throws(() => compose(CORE, fixture("(h) => ({ ops: { x: async () => page.request.get('u') } })")), /not valid/);
  const none = compose(CORE, fixture(null));
  assert.equal(none.text, CORE);
  assert.match(none.note, /no flowHelpers\.js/);
});

test("the cassette text cannot break out of its slot", () => {
  const injected = "(h) => ({ ops: {}, checks: [], loadWaitMs: $& })";
  const r = compose(CORE, fixture(injected));
  assert.ok(r.text.includes("loadWaitMs: $&"), "replacement characters are copied literally");
  assert.equal(r.text.split("/*cassette:begin*/").length, 2);
  assert.ok(flowShapeErrors("// c\n(h) => ({})\n// /*cassette:end*/").some((e) => /marker/.test(e)));
});

test("flowHelpers shape: one arrow expression, no module syntax", () => {
  assert.deepEqual(flowShapeErrors("// a\n// b\n(h) => ({ ops: {} })\n"), []);
  assert.deepEqual(flowShapeErrors("(h) => { return {}; }"), []);
  for (const bad of ["const x = 1;", "export default (h) => ({})", "async (h) => ({})", ""]) assert.ok(flowShapeErrors(bad).length > 0, bad);
});

test("the template's flow helpers compose and the op list reads right", () => {
  const t = inspectCassette(join(pluginCassettes(), "_template"), "client-name");
  assert.deepEqual(t.errors, []);
  const r = compose(CORE, t);
  assert.deepEqual(r.cassette, []);
  assert.equal(opNames("    a: async () => 1,\n      b: async () => 2,\n    async c() {},\n").join(), "a,b,c");
});

test("execute.md tells the agent to read exactly the lines that hold the ops list, SETTINGS and STEPS", () => {
  const md = readFileSync(fileURLToPath(new URL("../skills/play/references/execute.md", import.meta.url)), "utf8");
  const n = Number(md.match(/\(`head -(\d+)`\)/)[1]);
  const lines = CORE.split("\n");
  assert.ok(lines[n].includes("---------- helpers"), "the head count ends right before the helpers");
});

test("a cassette file that ends in a comment or extra semicolons still composes into a flow that parses", () => {
  for (const tail of ["// the end", ";;", "/* c */", "\n\n"]) {
    const r = compose(CORE, fixture(`(h) => ({ ops: {}, checks: [], loadWaitMs: 5 }) ${tail}\n`));
    assert.doesNotThrow(() => new Script(r.text), tail);
  }
});

test("an op named like a core op is refused when composing, and the cassette's own notes are shown", () => {
  assert.throws(() => compose(CORE, fixture("(h) => ({ ops: {\n    click: async () => ({}),\n  }, checks: [], loadWaitMs: 1 })")), /would replace a core op/);
  const r = compose(CORE, fixture("// ping {n}  answer with n\n(h) => ({ ops: {\n    ping: async () => ({}),\n  }, checks: [], loadWaitMs: 1 })"));
  assert.match(r.notes, /^ping \{n\}/);
  assert.deepEqual(r.cassette, ["ping"]);
});

test("the cassette gets the documented h, and a check op holds the frame while recording (rehearsal first)", async () => {
  const keysFlow = "(h) => ({ ops: {\n    keys: async () => ({ keys: Object.keys(h).sort(), box: typeof h.clickBox, rec: typeof h.isRecording }),\n    mark: async () => ({ marked: true }),\n  }, checks: ['mark'], loadWaitMs: 1 })";
  const text = compose(CORE, fixture(keysFlow)).text;
  const k = await play(text, [{ op: "keys" }]);
  assert.deepEqual(k.out.results[0].keys, ["SETTINGS", "clickBox", "grace", "isRecording", "page", "wait"]);
  assert.deepEqual([k.out.results[0].box, k.out.results[0].rec], ["function", "function"]);
  // one page, as in the real tool: a rehearsal, then a recording of the very same steps
  const waits = [], started = [];
  const page = { waitForTimeout: async (ms) => { waits.push(ms); }, goto: async () => {}, url: () => "u", evaluate: async () => ({ w: 1440, h: 900, dpr: 1 }),
    screencast: { start: async (o) => { started.push(o.path ?? "probe"); }, stop: async () => {}, showOverlay: async () => {}, showChapter: async () => {} } };
  const steps = [{ op: "record" }, { op: "mark" }];
  const mk = (clip) => (0, eval)(text.replace(/const STEPS = \[[\s\S]*?\n {2}\];/, `const STEPS = ${JSON.stringify(steps)};`).replace("clip: null,", `clip: ${JSON.stringify(clip)},`));
  const rehearsal = await mk(null)(page);
  assert.deepEqual(rehearsal.errors, []);
  assert.ok(!waits.includes(2500), "no hold while rehearsing");
  const take = await mk("/tmp/x.webm")(page);
  assert.deepEqual(take.errors, []);
  assert.ok(started.includes("/tmp/x.webm"));
  assert.ok(waits.includes(2500), "the frame is held after a cassette check while recording");
});

test("a cassette may not touch the screencast, the rehearsal record, or leave the base URL", () => {
  for (const bad of ["h.page.screencast.start({})", "h.page.__runitRehearsed.add('x')", "await page.goto('https://other.example/')"]) assert.equal(lintFlowHelpers(`${bad}\n`).length, 1, bad);
  assert.deepEqual(lintFlowHelpers("await page.goto(SETTINGS.baseUrl + '/products');\n"), []);
});
