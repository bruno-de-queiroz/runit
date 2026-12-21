import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { acquire, withLock } from "../lib/lock.mjs";

const saved = process.env.RUNIT_HOME;
after(() => { if (saved === undefined) delete process.env.RUNIT_HOME; else process.env.RUNIT_HOME = saved; });
const home = () => { const h = mkdtempSync(join(tmpdir(), "runit-lock-")); process.env.RUNIT_HOME = h; return h; };
const LOCK = fileURLToPath(new URL("../lib/lock.mjs", import.meta.url));

test("a held lock is not taken, and its release frees it", async () => {
  const h = home();
  const release = await acquire("demo");
  assert.equal(await acquire("demo", { waitMs: 0 }), null);
  await assert.rejects(withLock("demo", () => 1, { waitMs: 100 }), /another runit command/);
  release();
  assert.equal(existsSync(join(h, "state", "demo.lock")), false);
  assert.equal(await withLock("demo", () => "ran"), "ran");
});

test("a slow but living owner is never robbed, whatever the waiter's staleMs", async () => {
  home();
  const release = await acquire("slow");
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(await acquire("slow", { waitMs: 0, staleMs: 1 }), null); // older than the waiter's staleMs, but the owner is alive
  release();
});

test("a release that no longer owns the lock removes nothing", async () => {
  const h = home();
  const first = await acquire("own");
  const dir = join(h, "state", "own.lock");
  writeFileSync(join(dir, "owner.json"), JSON.stringify({ pid: process.pid, token: "someone-else", at: Date.now() })); // taken over meanwhile
  first();
  assert.ok(existsSync(dir), "another owner's lock stays");
});

test("a lock whose owner process is gone is taken over at once", async () => {
  const h = home();
  const child = spawn(process.execPath, ["-e", `import(${JSON.stringify(LOCK)}).then(async (m) => { await m.acquire("crash"); })`], { env: { ...process.env, RUNIT_HOME: h }, stdio: "ignore" });
  await new Promise((r) => child.on("close", r)); // it exits holding the lock: finally never ran
  const dir = join(h, "state", "crash.lock");
  assert.ok(existsSync(dir), "the crashed owner left its lock");
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, "owner.json"), "utf8"))).sort(), ["at", "pid", "staleMs", "token"]);
  const release = await acquire("crash", { waitMs: 0 });
  assert.notEqual(release, null);
  release();
});

test("two processes contending run one after the other", async () => {
  const h = home();
  const log = join(h, "log.txt");
  const code = `import(${JSON.stringify(LOCK)}).then(async (m) => { const fs = await import("node:fs"); await m.withLock("race", async () => { fs.appendFileSync(${JSON.stringify(log)}, "in\\n"); await new Promise((r) => setTimeout(r, 150)); fs.appendFileSync(${JSON.stringify(log)}, "out\\n"); }); })`;
  const run = () => new Promise((r) => spawn(process.execPath, ["-e", code], { env: { ...process.env, RUNIT_HOME: h }, stdio: "ignore" }).on("close", r));
  await Promise.all([run(), run(), run()]);
  assert.equal(readFileSync(log, "utf8"), "in\nout\n".repeat(3));
});
