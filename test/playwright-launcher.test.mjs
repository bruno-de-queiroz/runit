import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const launcher = new URL("../lib/mcp/playwright.mjs", import.meta.url).pathname;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// A stand-in for npx: it starts a long-lived "server" (and a grandchild standing in for the browser) and records their pids.
function fakeNpx() {
  const dir = mkdtempSync(join(tmpdir(), "runit-launch-"));
  const bin = join(dir, "npx");
  writeFileSync(bin, `#!/bin/sh\nsleep 300 &\necho $! > "${dir}/grandchild"\necho $$ > "${dir}/npx"\nwait\n`);
  chmodSync(bin, 0o755);
  return { dir, bin };
}
async function start() {
  const { dir, bin } = fakeNpx();
  const p = spawn("node", [launcher], { stdio: ["pipe", "ignore", "ignore"], env: { ...process.env, RUNIT_HOME: dir, RUNIT_NPX: bin, RUNIT_NO_UPDATE_CHECK: "1" } });
  for (let i = 0; i < 50 && !existsSync(join(dir, "grandchild")); i++) await sleep(100);
  const pids = { launcher: p.pid, npx: Number(readFileSync(join(dir, "npx"), "utf8")), grandchild: Number(readFileSync(join(dir, "grandchild"), "utf8")) };
  return { p, pids };
}
const gone = async (...pids) => { for (let i = 0; i < 60 && pids.some(alive); i++) await sleep(100); return pids.every((x) => !alive(x)); };

test("a signal to the launcher stops the whole chain below it", { skip: process.platform === "win32" }, async () => {
  const { p, pids } = await start();
  assert.ok(alive(pids.npx) && alive(pids.grandchild));
  p.kill("SIGTERM");
  assert.ok(await gone(pids.launcher, pids.npx, pids.grandchild), "nothing is left running");
});

test("Claude going away (the launcher's input closes) stops the whole chain too", { skip: process.platform === "win32" }, async () => {
  const { p, pids } = await start();
  p.stdin.end();
  assert.ok(await gone(pids.launcher, pids.npx, pids.grandchild), "nothing is left running");
});
