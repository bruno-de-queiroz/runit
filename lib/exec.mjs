// Runs other programs: an argument array, never a shell string. On POSIX each child gets its own process group, so a timeout,
// an interrupt of this process, or exit kills the child and everything it started. (Windows: only the child itself is killed.)
import { spawn } from "node:child_process";

const MAX = 64 * 1024 * 1024;
const live = new Set();
let armed = false;

function killAll() {
  for (const pid of live) { try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ } }
  live.clear();
}
function arm() {
  if (armed) return;
  armed = true;
  process.on("exit", killAll);
  for (const sig of ["SIGINT", "SIGTERM"]) process.once(sig, () => { killAll(); process.kill(process.pid, sig); });
}

// run("git", ["clone", ...], { cwd, timeoutMs, input }) -> { stdout, stderr }.
// timeoutMs: null or Infinity means no limit. Rejects with an Error carrying { code, signal, timedOut, stdout, stderr }.
export function run(cmd, args = [], { cwd, env, input, timeoutMs = 120_000, platform = process.platform } = {}) {
  return new Promise((resolve, reject) => {
    if (platform === "win32" && /\.(cmd|bat)$/i.test(cmd)) return reject(new Error(`${cmd}: Windows command shims are not supported yet`));
    const group = platform !== "win32";
    const child = spawn(cmd, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], detached: group });
    if (group && child.pid) { arm(); live.add(child.pid); }
    const out = [], err = [];
    let size = 0, over = false, timedOut = false;
    const kill = () => { try { group ? process.kill(-child.pid, "SIGKILL") : child.kill(); } catch { /* already gone */ } };
    const limited = Number.isFinite(timeoutMs) && timeoutMs > 0;
    const timer = limited ? setTimeout(() => { timedOut = true; kill(); }, Math.min(timeoutMs, 2 ** 31 - 1)) : null;
    const take = (list) => (b) => { size += b.length; if (size > MAX) { over = true; kill(); } else list.push(b); };
    child.stdout.on("data", take(out));
    child.stderr.on("data", take(err));
    child.on("error", (e) => { clearTimeout(timer); live.delete(child.pid); reject(e); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      live.delete(child.pid);
      const stdout = Buffer.concat(out).toString("utf8"), stderr = Buffer.concat(err).toString("utf8");
      const first = stderr.trim().split("\n")[0];
      const fail = (msg) => reject(Object.assign(new Error(msg), { code, signal, timedOut, stdout, stderr }));
      if (timedOut) return fail(`${cmd}: timed out after ${timeoutMs} ms`);
      if (over) return fail(`${cmd}: output larger than ${MAX} bytes`);
      if (code !== 0) return fail(`${cmd} ${signal ? `was stopped by ${signal}` : `exited ${code}`}${first ? `: ${first}` : ""}`);
      resolve({ stdout, stderr });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

// A long-lived child whose output the caller reads as it comes (the headless agent). Same process-group rule as run(): killTree()
// ends the child and everything it started, and the child is killed too if this process exits or is interrupted.
export function spawnStreaming(cmd, args = [], { cwd, platform = process.platform } = {}) {
  const group = platform !== "win32";
  const child = spawn(cmd, args, { cwd, stdio: ["pipe", "pipe", "pipe"], detached: group });
  if (group && child.pid) { arm(); live.add(child.pid); const drop = () => live.delete(child.pid); child.once("close", drop); child.once("error", drop); }
  child.killTree = () => { try { group && child.pid ? process.kill(-child.pid, "SIGKILL") : child.kill(); } catch { /* already gone */ } };
  return child;
}

// Starts a program that keeps running after this process exits (the dashboard server). No output is kept; returns the pid.
export function detach(cmd, args = [], { cwd, env } = {}) {
  const child = spawn(cmd, args, { cwd, env, stdio: "ignore", detached: true });
  child.on("error", () => {});
  child.unref();
  return child.pid;
}
