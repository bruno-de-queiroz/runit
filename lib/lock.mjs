// A lock between runit processes that change the same file (the settings, the source list, the video recorder install): a folder
// under state/ that the file system creates for one process only, holding owner.json { pid, token, at, staleMs }.
// - A lock is taken over only when its owner process is gone (a crash, Ctrl-C or a killed shell tool never runs `finally`), or when it
//   is older than the `staleMs` the OWNER declared (default an hour: a safety net against a reused process id), never merely because
//   it is slow and never because a waiter is impatient.
// - The takeover is a rename of the lock folder, which only one process can win, so two takers cannot delete each other's lock.
// - release() removes the lock only when it is still this process's own (the token matches).
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./home.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const readOwner = (dir) => { try { const o = JSON.parse(readFileSync(join(dir, "owner.json"), "utf8")); return Number.isInteger(o?.pid) && typeof o.token === "string" ? o : null; } catch { return null; } };
const discard = (dir) => { const gone = `${dir}.gone-${randomUUID()}`; try { renameSync(dir, gone); } catch { return; } rmSync(gone, { recursive: true, force: true }); };

// Waits up to `waitMs` (0: do not wait) and resolves release(), or null when it could not get the lock.
export async function acquire(name, { waitMs = 30_000, staleMs = 60 * 60_000 } = {}) {
  if (!/^[a-z-]+$/.test(name)) throw new Error("bad lock name");
  const root = join(dataDir(), "state"), dir = join(root, `${name}.lock`), end = Date.now() + waitMs, token = randomUUID();
  mkdirSync(root, { recursive: true });
  for (;;) {
    try {
      mkdirSync(dir);
      writeFileSync(join(dir, "owner.json"), JSON.stringify({ pid: process.pid, token, at: Date.now(), staleMs }));
      return () => { if (readOwner(dir)?.token === token) discard(dir); };
    } catch (e) { if (e.code !== "EEXIST" && e.code !== "ENOENT") throw e; }
    const owner = readOwner(dir);
    let age = 0;
    try { age = Date.now() - statSync(dir).mtimeMs; } catch { continue; } // gone meanwhile: try again
    // no owner file yet: its creator is between mkdir and write, give it a few seconds
    if (owner ? !alive(owner.pid) || Date.now() - owner.at > (Number.isFinite(owner.staleMs) ? owner.staleMs : 60 * 60_000) : age > 10_000) { discard(dir); continue; }
    if (Date.now() >= end) return null;
    await sleep(50);
  }
}

// Runs fn while holding the lock; throws a plain message when another runit command holds it too long.
export async function withLock(name, fn, opts) {
  const release = await acquire(name, opts);
  if (!release) throw new Error(`another runit command is changing the same files (${name}); try again in a moment`);
  try { return await fn(); } finally { release(); }
}
