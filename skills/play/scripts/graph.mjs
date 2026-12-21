#!/usr/bin/env node
// Local app-structure graph that grows with every validated test run.
//
// Nodes: page (a normalized route) and element (a locator that was used on a page, with optional quirk).
// Edges: contains (page -> element) and leadsTo (page -> page, from consecutive steps).
// The graph is a HINT for planning faster. It is never evidence: a verdict needs a fresh assertion in the current run.
// It stores structure only: no query strings, cookies, page text or ids (ids become :id).
//
// Usage:
//   graph.mjs learn <run.json> [--dir <path>]          merge a validated run into the app's graph
//   graph.mjs show --env <url> [--page <route>] [--dir <path>]
//   graph.mjs prune --env <url> [--days 90] [--dir <path>]
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { paramsOf } from "../../../lib/runs.mjs";
import { validateRun } from "./validate-run.mjs";
import { expand, graphDir } from "../../../lib/home.mjs";
import { isMain } from "../../../lib/is-main.mjs";

const STALE_DAYS = 30;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

// One graph per app. PR previews (pr-21722..., pr-21723...) collapse into the same app.
export function appKey(url) {
  const u = new URL(url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  return local ? `${u.hostname}_${u.port || "80"}` : u.hostname.replace(/\d+/g, "N");
}

// A path segment that is one of the run's parameters (a project key, a locale...) becomes ":<label>", so the routes of two runs with different values are one route.
// Only a value that reads like an identifier counts (it has a digit, "-" or "_", or is a locale code): a plain word such as a team's name is a page of the app.
const IDENTIFIER = /[\d_-]|^[a-z]{2}$/i;
export function normalizeRoute(urlOrPath, params = []) {
  const path = new URL(urlOrPath, "http://x").pathname;
  const named = new Map(params.filter((p) => IDENTIFIER.test(String(p.value))).map((p) => [String(p.value).toLowerCase(), `:${String(p.label).toLowerCase().replace(/[^a-z0-9]/g, "")}`]));
  const segs = path.split("/").filter(Boolean).map((s) => {
    if (named.has(s.toLowerCase())) return named.get(s.toLowerCase());
    if (UUID.test(s)) return ":id";
    UUID.lastIndex = 0;
    return /^\d+$/.test(s) ? ":n" : s;
  });
  return "/" + segs.join("/");
}

export function clean(text, max = 120) {
  return String(text ?? "")
    .replace(UUID, ":id")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const day = (d) => d.toISOString().slice(0, 10);
const edgeKey = (e) => `${e.from}|${e.type}|${e.to}`;

export function emptyGraph(app) {
  return { version: 1, app, updatedAt: null, nodes: {}, edges: {} };
}

export function loadGraph(dir, app) {
  const file = join(expand(dir), `${app}.json`);
  if (!existsSync(file)) return emptyGraph(app);
  try {
    const g = JSON.parse(readFileSync(file, "utf8"));
    if (g.version !== 1 || typeof g.nodes !== "object" || typeof g.edges !== "object") throw new Error("unexpected shape");
    return g;
  } catch {
    // A damaged cache must not block a run: keep the bad file for inspection and start fresh.
    renameSync(file, `${file}.corrupt-${Date.now()}`);
    return emptyGraph(app);
  }
}

export function saveGraph(dir, graph) {
  const file = join(expand(dir), `${graph.app}.json`);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(graph, null, 2) + "\n");
  renameSync(tmp, file); // atomic: a crash never leaves a half-written graph
}

// Merges one validated run into the graph. Each node and edge counts once per run.
export function learn(graph, run, now = new Date()) {
  const today = day(now);
  const params = paramsOf(run.env);
  const nodes = new Map(); // id -> node fields seen in this run
  const edges = new Map();

  const addNode = (id, fields) => nodes.set(id, { ...nodes.get(id), ...fields });
  const addEdge = (from, type, to) => edges.set(edgeKey({ from, type, to }), { from, type, to });

  for (const ac of run.acs ?? []) {
    let prevRoute = null;
    for (const step of ac.steps ?? []) {
      if (!step.page) continue;
      const route = normalizeRoute(step.page, params);
      const pageId = `page:${route}`;
      addNode(pageId, { type: "page", route });
      if (prevRoute && prevRoute !== route) addEdge(`page:${prevRoute}`, "leadsTo", pageId);
      prevRoute = route;

      const locators = [step.target, step.assertion?.locator].filter(Boolean).map((l) => clean(l));
      for (const locator of new Set(locators)) {
        const id = `element:${route}#${locator}`;
        addNode(id, { type: "element", page: route, locator });
        addEdge(pageId, "contains", id);
      }
      if (step.quirk && locators.length) {
        addNode(`element:${route}#${locators[0]}`, { quirk: clean(step.quirk, 200) });
      }
    }
  }

  for (const [id, fields] of nodes) {
    const old = graph.nodes[id];
    graph.nodes[id] = { ...old, ...fields, firstSeen: old?.firstSeen ?? today, lastSeen: today, seenCount: (old?.seenCount ?? 0) + 1 };
  }
  for (const [key, e] of edges) {
    const old = graph.edges[key];
    graph.edges[key] = { ...e, lastSeen: today, seenCount: (old?.seenCount ?? 0) + 1 };
  }
  graph.updatedAt = today;
  return { nodes: nodes.size, edges: edges.size };
}

const ageDays = (date, now) => Math.floor((now - new Date(date)) / 86400000);

export function show(graph, { page, now = new Date() } = {}) {
  const pages = Object.values(graph.nodes).filter((n) => n.type === "page" && (!page || n.route === page));
  if (pages.length === 0) return `No known structure for ${graph.app}${page ? ` at ${page}` : ""} yet.`;
  const out = [
    `Known structure for ${graph.app}. HINTS ONLY: try them first, fall back to a fresh snapshot, never treat them as evidence.`,
  ];
  for (const p of pages.sort((a, b) => b.seenCount - a.seenCount)) {
    const stale = ageDays(p.lastSeen, now) > STALE_DAYS ? " (stale)" : "";
    out.push(`\n${p.route}  [seen ${p.seenCount}x, last ${p.lastSeen}${stale}]`);
    const els = Object.values(graph.nodes).filter((n) => n.type === "element" && n.page === p.route);
    for (const e of els.sort((a, b) => b.seenCount - a.seenCount)) {
      const st = ageDays(e.lastSeen, now) > STALE_DAYS ? " (stale)" : "";
      out.push(`  - ${e.locator}  [seen ${e.seenCount}x${st}]${e.quirk ? `  QUIRK: ${e.quirk}` : ""}`);
    }
    for (const e of Object.values(graph.edges)) {
      if (e.type === "leadsTo" && e.from === `page:${p.route}`) out.push(`  -> ${e.to.slice(5)}  [seen ${e.seenCount}x]`);
    }
  }
  return out.join("\n");
}

export function prune(graph, days, now = new Date()) {
  let nodes = 0;
  let edges = 0;
  for (const [id, n] of Object.entries(graph.nodes)) {
    if (ageDays(n.lastSeen, now) >= days) {
      delete graph.nodes[id];
      nodes++;
    }
  }
  for (const [key, e] of Object.entries(graph.edges)) {
    if (!graph.nodes[e.from] || !graph.nodes[e.to]) {
      delete graph.edges[key];
      edges++;
    }
  }
  return { nodes, edges };
}

if (isMain(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const arg = (name) => {
    const i = rest.indexOf(name);
    return i > -1 ? rest[i + 1] : undefined;
  };
  const dir = arg("--dir") ?? graphDir();
  const fail = (msg) => {
    console.error(msg);
    process.exit(1);
  };

  if (cmd === "learn") {
    const file = rest.find((a) => !a.startsWith("--") && a !== dir);
    if (!file) fail("usage: graph.mjs learn <run.json> [--dir <path>]");
    const run = JSON.parse(readFileSync(file, "utf8"));
    const errors = validateRun(run);
    if (errors.length) fail(`Refusing to learn from an invalid run.json:\n${errors.map((e) => `- ${e}`).join("\n")}`);
    const graph = loadGraph(dir, appKey(run.env.url));
    const r = learn(graph, run);
    saveGraph(dir, graph);
    console.log(`learned ${r.nodes} nodes and ${r.edges} edges for ${graph.app}`);
  } else if (cmd === "show" || cmd === "prune") {
    const env = arg("--env");
    if (!env) fail(`usage: graph.mjs ${cmd} --env <url> [--dir <path>]`);
    const graph = loadGraph(dir, appKey(env));
    if (cmd === "show") {
      console.log(show(graph, { page: arg("--page") }));
    } else {
      const r = prune(graph, Number(arg("--days") ?? 90));
      saveGraph(dir, graph);
      console.log(`pruned ${r.nodes} nodes and ${r.edges} edges`);
    }
  } else {
    fail("usage: graph.mjs <learn|show|prune> ...");
  }
}
