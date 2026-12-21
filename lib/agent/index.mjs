// executeWithAgent: runs one task on an agent that runit does not own and returns one validated answer. It is the only place
// that starts an agent. What differs per agent lives in an adapter (lib/agent/claude.mjs): how to start it and how to read its
// output as neutral events. An adapter is { name, binary, command(request), parse(line), needsLoginFor(tool, names), loginHow?(tool), explain?(stopReason, request) }.
//
// It never throws: every outcome is an answer { status, message, ... } (see output.mjs), so a page can always show it.
// The answer is what the agent said; the caller checks it against what is really on disk before believing it.
import { spawnStreaming as nodeSpawn } from "../exec.mjs";
import { createInterface } from "node:readline";
import claude from "./claude.mjs";
import { SCHEMA, validateOutput } from "./output.mjs";

export const ADAPTERS = { claude };
export const adapterFor = (config) => ADAPTERS[config?.agent?.name ?? "claude"] ?? null;

// request: { prompt, tool, writes, cwd, budgetUsd, timeoutMs }. onEvent receives { type: "progress", text } only.
export function executeWithAgent(request, { adapter, onEvent = () => {}, signal, spawn = nodeSpawn } = {}) {
  return new Promise((resolve0) => {
    // The agent's own session id (from its start event, never from the model's answer) goes back with every answer, so a follow-up turn can resume it.
    let session;
    const resolve = (a) => resolve0(session && a?.status ? { ...a, session } : a);
    if (!adapter) return resolve({ status: "failed", message: "no agent is set up to run this" });
    let child, settled = false, timer;
    let closed = false;
    // The answer is given only once the process and what it started are gone, so nothing writes into the working folder afterwards.
    const finish = (answer) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (!child || closed) return resolve(answer);
      // Still not closed after 5 s: something kept the pipes open. Never hand back an answer that would be imported while it may write.
      const late = setTimeout(() => resolve({ status: "failed", message: `${adapter.name} did not exit when stopped; nothing was imported`, costUsd: answer.costUsd }), request.killGraceMs ?? 5000);
      child.once("close", () => { clearTimeout(late); resolve(answer); });
      try { child.killTree ? child.killTree() : child.kill("SIGTERM"); } catch { clearTimeout(late); resolve(answer); }
    };
    if (signal?.aborted) return resolve({ status: "failed", message: "stopped" });
    let args, stdin;
    try { ({ args, stdin } = adapter.command({ ...request, schema: SCHEMA })); } catch (e) { return finish({ status: "failed", message: `could not prepare ${adapter.name}: ${String(e.message).split("\n")[0]}` }); }
    try {
      child = spawn(adapter.binary, args, { cwd: request.cwd, stdio: ["pipe", "pipe", "pipe"] });
    } catch (e) { return finish({ status: "failed", message: `could not start ${adapter.name}: ${String(e.message).split("\n")[0]}` }); }
    child.on("close", () => { closed = true; });
    child.on("error", (e) => { closed = true; return finish({ status: "failed", message: e.code === "ENOENT" ? `${adapter.binary} was not found on this machine` : `could not run ${adapter.name}: ${String(e.message).split("\n")[0]}` }); });
    child.stdin?.on("error", () => {});
    child.stdin?.end(stdin ?? "");
    let err = ""; child.stderr?.on("data", (d) => { if (err.length < 4000) err += d; });
    timer = setTimeout(() => finish({ status: "failed", message: `${adapter.name} did not finish in ${Math.round((request.timeoutMs ?? 300_000) / 60000)} minutes and was stopped` }), request.timeoutMs ?? 300_000);
    signal?.addEventListener("abort", () => finish({ status: "failed", message: "stopped" }), { once: true });
    let cost, last;
    createInterface({ input: child.stdout }).on("line", (line) => {
      const ev = adapter.parse(line);
      if (!ev) return;
      if (ev.type === "init" && ev.session) session = ev.session;
      if (ev.type === "init" && adapter.needsLoginFor?.(request.tool, ev.needsLogin)) {
        // Known from the start, no model needed: the tool wants a login, and a background run cannot give one.
        return finish({ status: "needs_login", message: `${request.tool.name} needs you to log in`, service: request.tool.name, login: { service: request.tool.name, how: adapter.loginHow?.(request.tool) ?? "Log in to it, then try again here." } });
      }
      if (ev.type === "progress") { last = ev.text; onEvent(ev); }
      if (ev.type === "result") {
        cost = ev.costUsd;
        if (ev.error) return finish({ status: "failed", message: `${adapter.name} stopped: ${adapter.explain?.(ev.error, request, ev.detail) ?? ev.error}.${last ? ` Last step: ${last}.` : ""}`, costUsd: cost });
        try { finish({ ...validateOutput(ev.output), costUsd: cost }); } catch (e) { finish({ status: "failed", message: `the agent's answer could not be used (${e.message})`, costUsd: cost }); }
      }
    });
    child.on("close", (code) => finish({ status: "failed", message: `${adapter.name} ended without an answer${code ? ` (exit ${code})` : ""}${err.trim() ? `: ${err.trim().split("\n")[0].slice(0, 200)}` : ""}`, costUsd: cost }));
  });
}
