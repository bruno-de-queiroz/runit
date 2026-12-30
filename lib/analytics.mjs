// How long each test session took, kept by runit itself (never by the agent's word): the phase changes the marker script sees, and the turns the dashboard's
// agent ran. One small file per session, beside the active-run marker: <data dir>/analytics/<KEY>/<session start in ms>.json. It never leaves the machine.
// Everything here is best effort: a problem writing a timing must never stop a run.
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const WAITING = ["needs_input", "needs_login"];
const dirOf = (markerFile) => join(dirname(markerFile), "analytics");
const fileOf = (markerFile, key, startedAt) => join(dirOf(markerFile), key, `${Date.parse(startedAt)}.json`);
const ok = (key, startedAt) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(key ?? "") && Number.isFinite(Date.parse(startedAt));

function update(markerFile, key, startedAt, change) {
  try {
    if (!ok(key, startedAt)) return;
    const path = fileOf(markerFile, key, startedAt);
    let s;
    try { s = JSON.parse(readFileSync(path, "utf8")); } catch { s = { key, startedAt, phases: [], turns: [], journeys: [] }; }
    change(s);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path + ".tmp", JSON.stringify(s) + "\n");
    renameSync(path + ".tmp", path);
  } catch { /* timing is advisory */ }
}

// The marker was written: note a phase change and the journeys named so far.
export function recordMarker(markerFile, marker) {
  update(markerFile, marker.key, marker.startedAt, (s) => {
    if (marker.phase && s.phases.at(-1)?.phase !== marker.phase) s.phases.push({ phase: marker.phase, at: marker.updatedAt });
    if (marker.journey && !s.journeys.includes(marker.journey)) s.journeys.push(marker.journey);
    s.updatedAt = marker.updatedAt;
    delete s.endedAt; // a run that goes on after a "clear" is one session again
  });
}

// The run was closed (or discarded): that is when the session ended.
export function recordEnd(markerFile, marker, now = Date.now()) {
  update(markerFile, marker?.key, marker?.startedAt, (s) => { s.endedAt = new Date(now).toISOString(); });
}

// The agent's own transcript of a session (Claude Code keeps it as <id>.jsonl in a folder per project), as parsed rows; [] when it cannot be read.
export function transcriptRows(session, root = join(homedir(), ".claude", "projects")) {
  try {
    if (!/^[A-Za-z0-9-]{8,64}$/.test(session ?? "")) return [];
    for (const d of readdirSync(root)) {
      let text; try { text = readFileSync(join(root, d, `${session}.jsonl`), "utf8"); } catch { continue; }
      return text.split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
    }
  } catch { /* no transcript */ }
  return [];
}

// What the model used between two times, by phase: every assistant message once (a message is written as one row per content block, all with its id),
// put in the phase that was current at its time. `phases` is [{ phase, at }] in order.
export function tokensByPhase(rows, from, to, phases) {
  const out = {}, seen = new Set();
  const phaseAt = (t) => phases.findLast((p) => Date.parse(p.at) <= t)?.phase ?? phases[0]?.phase ?? "setup";
  for (const r of rows) {
    const u = r?.message?.usage, t = Date.parse(r?.timestamp ?? "");
    if (r?.type !== "assistant" || !u || !(t >= from && t <= to)) continue;
    const id = r.message.id ?? r.uuid;
    if (seen.has(id)) continue;
    seen.add(id);
    const b = (out[phaseAt(t)] ??= { calls: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0 });
    b.calls += 1; b.input += u.input_tokens ?? 0; b.output += u.output_tokens ?? 0; b.cacheWrite += u.cache_creation_input_tokens ?? 0; b.cacheRead += u.cache_read_input_tokens ?? 0;
  }
  return out;
}

// One turn of the dashboard's agent: when it ran, how it ended (a question, a login, done, failed), what it cost, and what it used per phase
// (read from the agent's transcript of that session, when `session` names one).
export function recordTurn(markerFile, marker, turn, rows = turn.session ? transcriptRows(turn.session) : []) {
  update(markerFile, marker?.key, marker?.startedAt, (s) => {
    for (const [phase, u] of Object.entries(tokensByPhase(rows, turn.startedAt, turn.endedAt, s.phases))) {
      const to = ((s.tokens ??= {})[phase] ??= { calls: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0 });
      for (const k of Object.keys(to)) to[k] += u[k];
    }
    s.turns.push({ startedAt: new Date(turn.startedAt).toISOString(), endedAt: new Date(turn.endedAt).toISOString(), status: turn.status, ...(Number.isFinite(turn.costUsd) ? { costUsd: turn.costUsd } : {}) });
    s.turns = s.turns.slice(-200);
  });
}

// A session as numbers: total, per phase, time the agent worked, time it waited for the runner, turns and cost. An unfinished session counts up to its last sign of life.
export function summarize(s) {
  const t0 = Date.parse(s.startedAt);
  const last = Math.max(Date.parse(s.endedAt ?? "") || 0, Date.parse(s.updatedAt ?? "") || 0, ...s.turns.map((t) => Date.parse(t.endedAt) || 0), t0);
  const end = s.endedAt ? Date.parse(s.endedAt) : last;
  const byName = new Map(); // a phase entered twice is still one segment
  s.phases.forEach((p, i) => { const ms = Math.max(0, (Date.parse(s.phases[i + 1]?.at ?? "") || end) - Date.parse(p.at)); byName.set(p.phase, (byName.get(p.phase) ?? 0) + ms); });
  const phases = [...byName].map(([phase, ms]) => ({ phase, ms, ...(s.tokens?.[phase] ? { tokens: s.tokens[phase] } : {}) }));
  const turns = [...s.turns].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
  const agentMs = turns.reduce((n, t) => n + Math.max(0, Date.parse(t.endedAt) - Date.parse(t.startedAt)), 0);
  const waitMs = turns.reduce((n, t, i) => (WAITING.includes(t.status) && turns[i + 1] ? n + Math.max(0, Date.parse(turns[i + 1].startedAt) - Date.parse(t.endedAt)) : n), 0);
  const cost = turns.reduce((n, t) => n + (t.costUsd ?? 0), 0);
  return { key: s.key, startedAt: s.startedAt, ...(s.endedAt ? { endedAt: s.endedAt } : {}), open: !s.endedAt, totalMs: Math.max(0, end - t0), phases, journeys: s.journeys ?? [], turns: turns.length, agentMs, waitMs, ...(turns.some((t) => t.costUsd !== undefined) ? { costUsd: Math.round(cost * 1000) / 1000 } : {}) };
}

// The sessions of one ticket, newest first.
export function sessionsOf(markerFile, key, limit = 50) {
  if (!ok(key, new Date().toISOString())) return [];
  const dir = join(dirOf(markerFile), key);
  try {
    return readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)).sort().reverse().slice(0, limit).flatMap((n) => { try { return [summarize(JSON.parse(readFileSync(join(dir, n), "utf8")))]; } catch { return []; } });
  } catch { return []; }
}
