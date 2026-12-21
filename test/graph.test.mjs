import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { appKey, normalizeRoute, clean, emptyGraph, learn, show, prune, loadGraph, saveGraph } from "../skills/play/scripts/graph.mjs";

const baseRun = () => ({
  env: { url: "https://app-21722.preview.europe-west1.gcp.integration.example.com/", params: [{ label: "Project", value: "sample-40" }] },
  acs: [
    {
      steps: [
        { page: "https://h/sample-40/products?page=2#x", target: "getByRole('checkbox', { name: 'select product a0747bc4-775b-4f08-a678-039e1559cb36' })", quirk: "native input hidden\noffscreen", assertion: { locator: "text /selected/" } },
        { page: "https://h/sample-40/products/a0747bc4-775b-4f08-a678-039e1559cb36/general", target: "getByRole('tab', { name: 'General' })" },
      ],
    },
  ],
});

test("PR previews collapse to one app, localhost keeps its port", () => {
  assert.equal(appKey("https://app-21722.preview.europe-west1.gcp.integration.example.com/"), appKey("https://app-9.preview.europe-west9.gcp.integration.example.com/x"));
  assert.equal(appKey("http://localhost:3001/a"), "localhost_3001");
  assert.notEqual(appKey("http://localhost:3001"), appKey("http://localhost:3002"));
});

test("routes drop query, hash, ids and the project key", () => {
  assert.equal(normalizeRoute("https://h/sample-40/products?x=1#y", [{ label: "Project", value: "sample-40" }]), "/:project/products");
  assert.equal(normalizeRoute("/admin/products", [{ label: "Team", value: "admin" }]), "/admin/products"); // a plain word is a page, not a placeholder
  assert.equal(normalizeRoute("/p/products/a0747bc4-775b-4f08-a678-039e1559cb36/general"), "/p/products/:id/general");
  assert.equal(normalizeRoute("/orders/12345"), "/orders/:n");
  assert.equal(normalizeRoute("https://h/"), "/");
});

test("clean strips ids and control characters and caps length", () => {
  assert.equal(clean("a0747bc4-775b-4f08-a678-039e1559cb36 x\n\ty"), ":id x y");
  assert.equal(clean("x".repeat(500)).length, 120);
});

test("learn records pages, elements, quirks and navigation without ids", () => {
  const g = emptyGraph("app");
  learn(g, baseRun(), new Date("2026-12-07"));
  const ids = Object.keys(g.nodes);
  assert.ok(ids.includes("page:/:project/products"));
  assert.ok(ids.includes("page:/:project/products/:id/general"));
  assert.ok(ids.every((i) => !/[0-9a-f]{8}-[0-9a-f]{4}/.test(i)));
  const el = Object.values(g.nodes).find((n) => n.type === "element" && n.quirk);
  assert.equal(el.quirk, "native input hidden offscreen");
  assert.ok(Object.keys(g.edges).some((k) => k.includes("|leadsTo|")));
});

test("learning twice counts once per run and never duplicates", () => {
  const g = emptyGraph("app");
  learn(g, baseRun(), new Date("2026-12-07"));
  const n = Object.keys(g.nodes).length;
  learn(g, baseRun(), new Date("2026-12-08"));
  assert.equal(Object.keys(g.nodes).length, n);
  assert.equal(g.nodes["page:/:project/products"].seenCount, 2);
  assert.equal(g.nodes["page:/:project/products"].firstSeen, "2026-12-07");
  assert.equal(g.nodes["page:/:project/products"].lastSeen, "2026-12-08");
});

test("show marks stale entries and says hints only", () => {
  const g = emptyGraph("app");
  learn(g, baseRun(), new Date("2026-10-01"));
  const out = show(g, { now: new Date("2026-12-07") });
  assert.match(out, /HINTS ONLY/);
  assert.match(out, /\(stale\)/);
  assert.match(out, /QUIRK: native input hidden offscreen/);
  assert.match(show(emptyGraph("x")), /No known structure/);
});

test("prune removes old nodes and their dangling edges", () => {
  const g = emptyGraph("app");
  learn(g, baseRun(), new Date("2026-06-01"));
  const r = prune(g, 90, new Date("2026-12-07"));
  assert.ok(r.nodes > 0);
  assert.deepEqual(g.nodes, {});
  assert.deepEqual(g.edges, {});
});

test("a corrupt graph file is set aside and a fresh graph is used", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-graph-"));
  writeFileSync(join(dir, "app.json"), "{ not json");
  const g = loadGraph(dir, "app");
  assert.deepEqual(g.nodes, {});
  assert.ok(readdirSync(dir).some((f) => f.startsWith("app.json.corrupt-")));
  saveGraph(dir, g);
  assert.deepEqual(loadGraph(dir, "app").nodes, {});
});

test("CLI refuses an invalid run.json and learns from a valid one", () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-graph-"));
  const script = new URL("../skills/play/scripts/graph.mjs", import.meta.url).pathname;
  const bad = join(dir, "bad.json");
  writeFileSync(bad, JSON.stringify({ env: { url: "http://localhost:3001" } }));
  assert.equal(spawnSync("node", [script, "learn", bad, "--dir", dir], { encoding: "utf8" }).status, 1);

  const run = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
  run.acs[0].steps[0].page = "http://localhost:3001/projects/list";
  run.acs[0].steps[0].target = "getByRole('button', { name: 'Save' })";
  const good = join(dir, "good.json");
  writeFileSync(good, JSON.stringify(run));
  const learned = spawnSync("node", [script, "learn", good, "--dir", dir], { encoding: "utf8" });
  assert.equal(learned.status, 0, learned.stderr);
  const shown = spawnSync("node", [script, "show", "--env", "http://localhost:3001", "--dir", dir], { encoding: "utf8" });
  assert.match(shown.stdout, /\/projects\/list/);
});
