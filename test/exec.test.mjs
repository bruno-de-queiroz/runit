import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../lib/exec.mjs";

const node = process.execPath;

test("run returns stdout and passes arguments untouched (no shell)", async () => {
  const { stdout } = await run(node, ["-e", "process.stdout.write(process.argv[1])", "a b;$(x) \"q\""]);
  assert.equal(stdout, 'a b;$(x) "q"');
});

test("a non-zero exit rejects with the first line of stderr", async () => {
  await assert.rejects(run(node, ["-e", "console.error('boom\\nmore'); process.exit(3)"]), (e) => e.code === 3 && /boom/.test(e.message) && !/more/.test(e.message));
});

test("a missing program rejects", async () => {
  // an empty PATH: a PATH entry this machine cannot read (a Windows mount under WSL) would give EACCES instead
  await assert.rejects(run("runit-no-such-program-xyz", [], { env: { PATH: "/runit-no-such-dir" } }), /ENOENT/);
});

test("a timeout kills the child", async () => {
  const t = Date.now();
  await assert.rejects(run(node, ["-e", "setTimeout(()=>{}, 30000)"], { timeoutMs: 300 }), /timed out/);
  assert.ok(Date.now() - t < 5000);
});

test("stdin is passed through", async () => {
  const { stdout } = await run(node, ["-e", "process.stdin.pipe(process.stdout)"], { input: "hello" });
  assert.equal(stdout, "hello");
});

test("windows command shims are refused with a clear message", async () => {
  await assert.rejects(run("gws.cmd", [], { platform: "win32" }), /not supported yet/);
});

test("no timeout with Infinity or null; a signal exit is named", async () => {
  assert.equal((await run(node, ["-e", "process.stdout.write('ok')"], { timeoutMs: Infinity })).stdout, "ok");
  assert.equal((await run(node, ["-e", "process.stdout.write('ok')"], { timeoutMs: null })).stdout, "ok");
  await assert.rejects(run(node, ["-e", "process.kill(process.pid, 'SIGTERM')"]), (e) => e.signal === "SIGTERM" && /stopped by SIGTERM/.test(e.message) && !/: $/.test(e.message));
});

test("a timeout error carries the flag and the partial output", async () => {
  await assert.rejects(run(node, ["-e", "process.stdout.write('part'); setTimeout(()=>{}, 30000)"], { timeoutMs: 400 }), (e) => e.timedOut === true && e.stdout === "part");
});

test("interrupting the parent takes its children down with it", async () => {
  const { mkdtempSync, writeFileSync, existsSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawn } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "runit-sig-")), pidFile = join(dir, "pid");
  const lib = new URL("../lib/exec.mjs", import.meta.url).href;
  writeFileSync(join(dir, "p.mjs"), `import { run } from ${JSON.stringify(lib)}; import { writeFileSync } from "node:fs";
    run(process.execPath, ["-e", "require('fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(()=>{}, 60000)", ${JSON.stringify(pidFile)}], { timeoutMs: null }).catch(() => {}); setInterval(()=>{}, 1000);`);
  const parent = spawn(node, [join(dir, "p.mjs")], { stdio: "ignore" });
  for (let i = 0; i < 100 && !existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 50));
  const { readFileSync } = await import("node:fs");
  const child = Number(readFileSync(pidFile, "utf8"));
  parent.kill("SIGINT");
  await new Promise((r) => parent.on("close", r));
  await new Promise((r) => setTimeout(r, 200));
  assert.throws(() => process.kill(child, 0), /ESRCH/);
});

test("spawnStreaming: killTree ends the child and what it started", { skip: process.platform === "win32" }, async () => {
  const { spawnStreaming } = await import("../lib/exec.mjs");
  const child = spawnStreaming("sh", ["-c", "sleep 60 & echo $!; wait"]);
  const grandchild = Number(await new Promise((resolve) => child.stdout.once("data", (d) => resolve(String(d).trim()))));
  assert.ok(grandchild > 1);
  const closed = new Promise((r) => child.once("close", r));
  child.killTree(); await closed;
  await new Promise((r) => setTimeout(r, 100));
  // gone, or only a zombie waiting for an init that does not reap (a container): neither is running
  const { execFileSync } = await import("node:child_process");
  const state = (() => { try { return execFileSync("ps", ["-o", "stat=", "-p", String(grandchild)], { encoding: "utf8" }).trim(); } catch { return ""; } })();
  assert.ok(state === "" || state.startsWith("Z"), `still running: ${state}`);
});
