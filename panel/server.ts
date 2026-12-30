#!/usr/bin/env node
// Local runit panel: lists the runs in the local mirror (~/.runit/tickets/<KEY>/) and plays their clips with the check markers.
// It calls no API, MCP or CLI itself: what is held remotely is only what the skill recorded locally (record-publish.mjs). A click may
// start one headless agent task (lib/agent/), which does the storage and ticket work with the agent's own tools.
// Usage: node panel/server.ts [--local <dir>] [--port 4173]      (local default: ~/.runit/tickets; binds to 127.0.0.1 only)
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage as Req, type Server, type ServerResponse as Res } from "node:http";
import { dirname, join } from "node:path";
import { inputsOf, listCassettes, matchCassette } from "../lib/cassette.mjs";
import { loadLocal } from "../lib/listing.mjs";
import { activeFile, dashboardFile, expand, mirrorDir, tilde } from "../lib/home.mjs";
import { sessionsOf } from "../lib/analytics.mjs";
import { freeEntry, freeRunFiles } from "../lib/mirror.mjs";
import { clearActive, readActive } from "../skills/play/scripts/active-run.mjs";
import { isMain } from "../lib/is-main.mjs";
import { pluginVersion } from "../lib/version.mjs";
import { readConfig } from "../lib/config.mjs";
import { hostAllowed } from "../lib/doctor.mjs";
import { adapterFor } from "../lib/agent/index.mjs";
import { createAgentRunner } from "../lib/agent/runner.mjs";
import { saveSettings, settingsView } from "../lib/settings.mjs";

type Json = (body: unknown, code?: number, extra?: Record<string, string>) => void;
type Listing = { runs: { localPath: string }[]; media: Map<string, { path: string; name: string }>; at: number };
// What lib/*.mjs is given and returns, as far as the server uses it (the libraries stay plain JS).
type Loose = (...a: never[]) => unknown;
const STALE_MS = 10 * 60_000;
export type PanelOptions = {
  localDir?: string; loadLocalRuns?: (dir: string) => Promise<Omit<Listing, "at">>; active?: () => unknown; clear?: () => void; config?: () => unknown;
  adapter?: (config: unknown) => unknown; runTask?: Loose; cassettes?: () => { name: string; origin: string; errors: string[]; header?: { version?: unknown; match?: { hosts?: unknown } } }[]; save?: (patch: Record<string, unknown>) => Promise<unknown> | unknown;
};
type AgentRunner = { view(): { state?: string } | null; start(type: string, params: object): { ok: true; view: unknown } | { ok: false; status: number; error: string }; cancel(id: string): { ok: true; view: unknown } | { ok: false; status: number; error: string } };
const makeAgent = createAgentRunner as unknown as (o: Record<string, unknown>) => AgentRunner;
const say = (e: unknown) => String((e as Error)?.message ?? e).split("\n")[0];
const ASSET: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const TYPES: Record<string, string> = { ".webm": "video/webm", ".png": "image/png" };
const VERSION = pluginVersion(); // read once: a server keeps answering with the version it was started from, even if the plugin folder is replaced
const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

type CassetteItem = ReturnType<NonNullable<PanelOptions["cassettes"]>>[number];
const cassetteView = (c: CassetteItem) => ({ name: c.name, origin: c.origin, version: c.header?.version ?? null, hosts: Array.isArray(c.header?.match?.hosts) ? (c.header.match.hosts as unknown[]).filter((h) => typeof h === "string") : [], valid: c.errors.length === 0, inputs: inputsOf(c) });

export function createPanel({ localDir = mirrorDir(), loadLocalRuns = loadLocal as PanelOptions["loadLocalRuns"] & {}, active = readActive as () => unknown, clear = clearActive as () => void, config = readConfig as () => unknown, adapter = adapterFor as (c: unknown) => unknown, runTask, cassettes = listCassettes as NonNullable<PanelOptions["cassettes"]>, save = saveSettings as NonNullable<PanelOptions["save"]> }: PanelOptions = {}): Server {
  let local: Listing | null = null;
  const token = randomBytes(24).toString("hex"); // per server start; only this page can read it (a cross-site page cannot read our responses)
  const readLocal = async (force?: boolean): Promise<Listing> => {
    if (!local || force || Date.now() - local.at > 3_000) local = { ...(await loadLocalRuns(localDir)), at: Date.now() };
    return local;
  };
  // Writes and deletes are for this page only: on this host, from this origin.
  const ownPage = (req: Req) => {
    const host = req.headers.host ?? "", origin = req.headers.origin;
    return LOCAL_HOST.test(host) && !(origin && new URL(origin).host !== host);
  };
  // Starting or stopping an agent task spends money and reaches other systems, so it asks more than a local write: this host,
  // an Origin that is this page (a missing one is refused), a JSON body (a cross-site page cannot send one without a
  // preflight, which gets no approval here) and the start token.
  const agentCaller = (req: Req) => {
    try {
      const host = req.headers.host ?? "", origin = req.headers.origin ?? "";
      if (!LOCAL_HOST.test(host) || new URL(origin).host !== host) return false;
      if (["POST", "PUT"].includes(req.method ?? "") && !/^application\/json(;|$)/i.test(req.headers["content-type"] ?? "")) return false;
      const given = Buffer.from(String(req.headers["x-runit-token"] ?? "")), want = Buffer.from(token);
      return given.length === want.length && timingSafeEqual(given, want);
    } catch { return false; }
  };
  const agent = makeAgent({ getConfig: () => config(), getAdapter: (c: unknown) => adapter(c), getListing: () => local, mirror: localDir, ...(runTask ? { run: runTask } : {}) });
  // Settings: anyone on this machine's page may read them (choices only, never a credential); changing them takes the same
  // credentials as starting an agent task, because a budget or a model is a spending decision.
  const settingsRoute = async (req: Req, _res: Res, json: Json) => {
    if (req.method === "GET") return json({ settings: settingsView(config()) }, 200, { "cache-control": "no-store" });
    if (req.method !== "PUT") return json({ error: "not found" }, 404);
    if (!agentCaller(req)) return json({ error: "forbidden" }, 403);
    const chunks: Buffer[] = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 10_000) return json({ error: "request too large" }, 413); chunks.push(c); }
    let patch: unknown;
    try { patch = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return json({ error: "bad request" }, 400); }
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) return json({ error: "send an object of settings" }, 400);
    try { return json({ settings: settingsView(await save(patch as Record<string, unknown>)) }); } catch (e) { const field = (e as { field?: string }).field; return json({ error: say(e), ...(field ? { field } : {}) }, 400); }
  };
  const agentRoute = async (req: Req, _res: Res, url: URL, json: Json) => {
    if (req.method === "GET" && url.pathname === "/api/agent") return json({ task: agent.view() }, 200, { "cache-control": "no-store" });
    if (!agentCaller(req)) return json({ error: "forbidden" }, 403);
    if (req.method === "POST" && url.pathname === "/api/agent") {
      const chunks: Buffer[] = []; let n = 0;
      for await (const c of req) { n += c.length; if (n > 10_000) return json({ error: "request too large" }, 413); chunks.push(c); }
      let body: { type?: unknown; params?: unknown; confirm?: unknown };
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return json({ error: "bad request" }, 400); }
      if (!body || typeof body !== "object" || typeof body.type !== "string" || body.confirm !== true) return json({ error: "send { type, params, confirm: true } after the runner has seen the request" }, 400);
      await readLocal(true);
      const r = agent.start(body.type as string, body.params && typeof body.params === "object" ? body.params : {});
      return r.ok ? json({ task: r.view }, 202) : json({ error: r.error }, r.status);
    }
    // Discard the marker of a run nobody is driving any more (the dashboard restarted, the page was closed). Never while a task runs here,
    // and never for a marker updated in the last ten minutes: a session in a terminal keeps it fresh.
    if (req.method === "DELETE" && url.pathname === "/api/agent/marker") {
      if (agent.view()?.state === "running") return json({ error: "an agent task is running" }, 409);
      const a = active() as { updatedAt?: string } | null;
      if (a && Date.now() - Date.parse(a.updatedAt ?? "") < STALE_MS) return json({ error: "that run was active a moment ago; stop it where it runs" }, 409);
      clear();
      return json({ ok: true });
    }
    const m = url.pathname.match(/^\/api\/agent\/([\w-]+)$/);
    if (req.method === "DELETE" && m) { const r = agent.cancel(m[1]); return r.ok ? json({ task: r.view }) : json({ error: r.error }, r.status); }
    return json({ error: "not found" }, 404);
  };
  // Which deletes are allowed is decided in lib/mirror.mjs; this only checks the caller and maps the result onto HTTP.
  const freeLocal = async (req: Req, _res: Res, key: string, runId: string, json: Json, force = false) => {
    if (!ownPage(req)) return json({ error: "forbidden" }, 403);
    const { status, ...body } = freeRunFiles(await readLocal(true), key, runId, { force });
    if (status === 200) await readLocal(true);
    return json(body, status);
  };
  const freeEntryOf = async (req: Req, _res: Res, key: string, json: Json, force: boolean) => {
    if (!ownPage(req)) return json({ error: "forbidden" }, 403);
    const { status, ...body } = freeEntry(await readLocal(true), localDir, key, { force });
    if (status === 200) await readLocal(true);
    return json(body, status);
  };
  const summary = async (req: Req, _res: Res, url: URL, json: Json) => {
    const NAME = /^[\w.-]+$/;
    if (req.method === "GET" && url.pathname === "/api/summary") {
      const key = url.searchParams.get("key") ?? "";
      if (!NAME.test(key)) return json({ error: "bad key" }, 400);
      let names: string[] = [];
      try { names = readdirSync(join(localDir, key)).filter((n) => n.endsWith("-summary.md")); } catch { /* no folder, no summaries */ }
      return json({ summaries: names.map((n) => {
        const path = join(localDir, key, n);
        return { base: n.slice(0, -"-summary.md".length), text: readFileSync(path, "utf8"), modifiedTime: statSync(path).mtime.toISOString() };
      }) }, 200, { "cache-control": "no-store" });
    }
    const m = url.pathname.match(/^\/api\/summary\/([\w.-]+)\/([\w.-]+)$/);
    if (req.method === "PUT" && m) {
      // Only this page, on this host, may write; and only into a summary the agent already created.
      if (!ownPage(req)) return json({ error: "forbidden" }, 403);
      const path = join(localDir, m[1], `${m[2]}-summary.md`);
      if (!existsSync(path)) return json({ error: "no such summary; ask the agent to write it first" }, 404);
      const chunks: Buffer[] = []; let n = 0;
      for await (const c of req) { n += c.length; if (n > 40_000) return json({ error: "summary too large (at most 20,000 characters, what posting accepts)" }, 413); chunks.push(c); }
      writeFileSync(path, Buffer.concat(chunks).toString("utf8"));
      return json({ ok: true, modifiedTime: statSync(path).mtime.toISOString() });
    }
    return json({ error: "not found" }, 404);
  };
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const json: Json = (body, code = 200, extra = {}) => { res.writeHead(code, { "content-type": "application/json", ...extra }); res.end(JSON.stringify(body)); };
    try {
      // Only this machine, by its own name: a page on another site that points its own name at 127.0.0.1 (DNS rebinding) is refused.
      if (!LOCAL_HOST.test(req.headers.host ?? "")) { res.writeHead(403); return res.end("forbidden"); }
      // The built page (panel/dist, committed): only files that exist in it are served, by exact name. Every other address without a file extension and outside /api and /media is a page of the app (its routes are paths), so it gets the same index.html.
      const isPage = !/^\/(api|media)\//.test(url.pathname) && !/\.[a-z0-9]+$/i.test(url.pathname);
      if (req.method === "GET" && (isPage || /^\/(assets\/[\w.-]+|favicon\.svg)$/.test(url.pathname))) {
        const name = isPage ? "index.html" : url.pathname.slice(1), file = new URL(`./dist/${name}`, import.meta.url);
        if (!existsSync(file)) { res.writeHead(503, { "content-type": "text/plain" }); return res.end("the dashboard is not built: run npm run build"); }
        res.writeHead(200, { "content-type": ASSET[name.match(/\.[a-z]+$/)?.[0] ?? ""] ?? "application/octet-stream", "cache-control": name.startsWith("assets/") ? "max-age=31536000, immutable" : "no-cache" });
        return res.end(readFileSync(file));
      }
      // The brand marks for links, chosen by provider name (generated by scripts/update-marks.mjs).
      if (url.pathname === "/marks.json") {
        res.writeHead(200, { "content-type": "application/json", "cache-control": "max-age=3600" });
        return res.end(readFileSync(new URL("./marks.json", import.meta.url)));
      }
      // `runit` tells the dashboard command which server and version this is (it replaces one left by an older plugin copy).
      if (url.pathname === "/api/active") return json({ active: active(), runit: { version: VERSION, pid: process.pid }, agentToken: token }, 200, { "cache-control": "no-store" });
      if (url.pathname === "/api/runs") {
        const s = await readLocal(url.searchParams.has("refresh"));
        const keys = s.runs.map((k: { localPath: string }) => ({ ...k, localPath: tilde(k.localPath) }));
        return json({ localDir: tilde(localDir), loadedAt: new Date(s.at).toISOString(), keys });
      }
      // The summarys (<base-run-id>-summary.md in the local mirror). runit only reads and edits these local files;
      // sending anything anywhere is the agent's job, never the dashboard's.
      // How long each test session of a ticket took, as runit measured it (read only).
      if (url.pathname === "/api/analytics") return json({ sessions: sessionsOf(activeFile(), url.searchParams.get("key") ?? "") }, 200, { "cache-control": "no-store" });
      if (url.pathname === "/api/summary" || url.pathname.startsWith("/api/summary/")) return summary(req, res, url, json);
      // Read only: which cassettes exist and what each asks for (the play form shows them); names, origin, host patterns and parameters, never their files or where they are.
      if (url.pathname === "/api/cassettes") return json({ cassettes: cassettes().map(cassetteView) }, 200, { "cache-control": "no-store" });
      // Which cassette fits an environment (by its host only, as the run does): one, a tie to choose from, none, or never.
      if (url.pathname === "/api/cassettes/match") {
        const m = matchCassette(url.searchParams.get("env") ?? "", cassettes() as Parameters<typeof matchCassette>[1], url.searchParams.get("cassette") ?? "");
        const env = url.searchParams.get("env") ?? "";
        return json({ kind: m.kind, allowed: m.host ? hostAllowed(env, ((config() as { allowedHosts?: string[] } | null)?.allowedHosts) ?? []) : null, cassettes: m.best.map(cassetteView) }, 200, { "cache-control": "no-store" });
      }
      if (url.pathname === "/api/settings") return settingsRoute(req, res, json);
      if (url.pathname === "/api/agent" || url.pathname.startsWith("/api/agent/")) return agentRoute(req, res, url, json);
      const entry = url.pathname.match(/^\/api\/local\/([\w.-]+)$/);
      if (entry && req.method === "DELETE") return freeEntryOf(req, res, entry[1], json, url.searchParams.get("force") === "1");
      const del = url.pathname.match(/^\/api\/local\/([\w.-]+)\/([\w.-]+)$/);
      if (del && req.method === "DELETE") return freeLocal(req, res, del[1], del[2], json, url.searchParams.get("force") === "1");
      const m = url.pathname.match(/^\/media\/([\w-]+)$/);
      if (m) {
        // Only files seen in the local listing are served, never an arbitrary path.
        const file = (await readLocal(false)).media.get(m[1]) ?? (await readLocal(true)).media.get(m[1]);
        if (!file) { res.writeHead(404); return res.end("unknown file"); }
        const size = statSync(file.path).size;
        const type = TYPES[file.name.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase() ?? ""] ?? "application/octet-stream";
        const r = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
        if (r) {
          const start = r[1] === "" ? Math.max(0, size - Number(r[2])) : Number(r[1]);
          const end = r[1] === "" || r[2] === "" ? size - 1 : Math.min(Number(r[2]), size - 1);
          if (start > end || start >= size) { res.writeHead(416, { "content-range": `bytes */${size}` }); return res.end(); }
          res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
          return createReadStream(file.path, { start, end }).pipe(res);
        }
        res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": size });
        return createReadStream(file.path).pipe(res);
      }
      res.writeHead(404);
      res.end("not found");
    } catch (e) {
      json({ error: say(e) }, 500);
    }
  });
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n: string) => { const i = args.indexOf(n); return i > -1 ? args[i + 1] : null; };
  const localDir = opt("--local") ? expand(opt("--local")) : mirrorDir();
  const port = Number(opt("--port") ?? 4173);
  createPanel({ localDir }).listen(port, "127.0.0.1", () => {
    console.log(`runit: http://127.0.0.1:${port}  (runs from ${tilde(localDir)})`);
    const file = dashboardFile();
    try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify({ pid: process.pid, port, version: VERSION })); } catch { /* the dashboard still works; it just cannot be replaced by the command */ }
    process.on("exit", () => { try { if (JSON.parse(readFileSync(file, "utf8")).pid === process.pid) rmSync(file); } catch { /* already gone */ } });
    for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(0));
  });
}
