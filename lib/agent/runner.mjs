// One agent task at a time for the dashboard: start it, read what it is doing, stop it. State lives in memory only; the
// result is what runTask (tasks.mjs) returns after runit has checked it. Nothing here touches HTTP.
import { randomUUID } from "node:crypto";
import { runTask } from "./tasks.mjs";

const MAX_EVENTS = 1; // the page shows only what the agent is doing now

export function createAgentRunner({ getConfig, getAdapter, getListing, mirror, run = runTask } = {}) {
  let current = null; // { id, type, key?, startedAt, state: "running" | "finished", events: [], answer?, abort }

  const view = () => current && { id: current.id, type: current.type, ...(current.key ? { key: current.key } : {}), ...(current.inputs ? { inputs: current.inputs } : {}), startedAt: current.startedAt, state: current.state, events: current.events, answer: current.answer ?? null };

  return {
    view,
    // Returns { ok: true, view } or { ok: false, status, error }. A second task while one runs is refused, never queued.
    start(type, params) {
      if (current?.state === "running") return { ok: false, status: 409, error: "an agent task is already running" };
      // A dry run waiting for its runner holds the marker and its session: another task would replace it. It ends from the Play page.
      if (type !== "play" && current?.type === "play" && current.state === "finished" && ["needs_input", "needs_login"].includes(current.answer?.status)) return { ok: false, status: 409, error: "a dry run is waiting for you on the Play page: finish or abandon it first" };
      const abort = new AbortController();
      const key = typeof params?.key === "string" && /^[\w.-]{1,60}$/.test(params.key) ? params.key : undefined; // shown by the header, so only a plain ticket key
      // A play run's own inputs, so any tab (or browser) can send the next turn; the session and answers are not part of them.
      const inputs = type === "play" && key ? Object.fromEntries(["key", "env", "journeys", "cassette", "params"].filter((k) => params[k] !== undefined).map((k) => [k, params[k]])) : undefined;
      const task = { id: randomUUID(), type, key, inputs, startedAt: new Date().toISOString(), state: "running", events: [], abort };
      current = task;
      // Inside the promise, so a config that cannot be read ends the task as failed instead of leaving it running.
      Promise.resolve().then(() => { const config = getConfig(); return run(type, params, {
        config, adapter: getAdapter(config), listing: getListing?.(), signal: abort.signal, ...(mirror ? { mirror } : {}),
        onEvent: (e) => { if (e?.type === "progress" && typeof e.text === "string") { task.events.push(e.text.slice(0, 300)); if (task.events.length > MAX_EVENTS) task.events.shift(); } },
      }); }).then((answer) => { task.answer = answer; }, (e) => { task.answer = { status: "failed", message: String(e?.message ?? e).split("\n")[0] }; })
        .finally(() => { task.state = "finished"; });
      return { ok: true, view: view() };
    },
    cancel(id) {
      if (!current || current.id !== id) return { ok: false, status: 404, error: "no such task" };
      if (current.state === "running") current.abort.abort();
      return { ok: true, view: view() };
    },
  };
}
