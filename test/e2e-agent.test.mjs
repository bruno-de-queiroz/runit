// End to end, with the real thing: the panel server, the real `claude -p` adapter, a real (fake) storage command-line program and a
// remote folder of two runs. Costs a few cents and needs a logged-in `claude`, so it only runs when asked:
//   RUNIT_E2E=1 npm test   (or: npm run test:e2e)
// Proves: a folder with several runs is never imported without a pick, the pick is honoured, and only the picked run lands.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { createPanel } from "../panel/server.ts";

const have = spawnSync("claude", ["--version"], { encoding: "utf8" }).status === 0;
// The agent reads the link with whatever the user's own permission rules allow, so this test needs Bash(fakestore *) in ~/.claude/settings.json.
const allowed = (() => { try { return readFileSync(join(process.env.HOME, ".claude", "settings.json"), "utf8").includes("Bash(fakestore"); } catch { return false; } })();
const skip = !process.env.RUNIT_E2E ? "set RUNIT_E2E=1 to run (uses the real claude, costs a few cents)" : !have ? "claude is not installed" : !allowed ? "add Bash(fakestore *) to permissions.allow in ~/.claude/settings.json (the agent only uses tools you already allow)" : false;
const example = JSON.parse(readFileSync(new URL("../skills/play/references/run.example.json", import.meta.url), "utf8"));
const LINK = "https://store.test/folder/1";
const A = "20261210-1000-aaaa", B = "20261210-1100-bbbb";

test("e2e: import of a link whose folder holds two runs asks for a pick, then imports only that run", { skip, timeout: 600_000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), "runit-e2e-home-")), remote = mkdtempSync(join(tmpdir(), "runit-e2e-remote-")), bin = mkdtempSync(join(tmpdir(), "runit-e2e-bin-"));
  for (const id of [A, B]) {
    writeFileSync(join(remote, `${id}-run.json`), JSON.stringify({ ...example, runId: id, ticket: { ...example.ticket, key: "E2E-1" } }));
    writeFileSync(join(remote, `${id}.webm`), "CLIP " + id);
  }
  // The storage tool: `fakestore list <link>` prints each file's name and its https link, `fakestore get <link> <name>` saves one into the current folder.
  const tool = join(bin, "fakestore");
  writeFileSync(tool, `#!/usr/bin/env node
const fs = require("fs"), path = require("path");
const REMOTE = ${JSON.stringify(remote)}, LINK = ${JSON.stringify(LINK)};
const [cmd, link, name] = process.argv.slice(2);
if (cmd === "--help" || !cmd) { console.log("usage: fakestore list <link> (name and link of each file) | fakestore get <link> <file name>   (saves the file into the current folder)"); process.exit(0); }
if (link !== LINK) { console.error("unknown link"); process.exit(1); }
if (cmd === "list") { for (const n of fs.readdirSync(REMOTE)) console.log(n + "\\t" + LINK + "/" + n); process.exit(0); }
if (cmd === "get" && /^[\\w.-]+$/.test(name || "") && fs.existsSync(path.join(REMOTE, name))) { fs.copyFileSync(path.join(REMOTE, name), path.join(process.cwd(), name)); console.log("saved " + name); process.exit(0); }
console.error("bad command"); process.exit(1);
`);
  chmodSync(tool, 0o755);
  process.env.RUNIT_HOME = home;
  process.env.PATH = bin + delimiter + process.env.PATH;
  // No config at all: reading a link needs none.

  const srv = createPanel({ localDir: join(home, "tickets") });
  srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const token = (await (await fetch(`${base}/api/active`)).json()).agentToken;
    const h = { origin: base, "content-type": "application/json", "x-runit-token": token };
    const runTask = async (params) => {
      const start = await fetch(`${base}/api/agent`, { method: "POST", headers: h, body: JSON.stringify({ type: "import", params, confirm: true }) });
      assert.equal(start.status, 202, await start.clone().text());
      const until = Date.now() + 280_000;
      for (;;) {
        const t = (await (await fetch(`${base}/api/agent`)).json()).task;
        if (t.state === "finished") return t.answer;
        assert.ok(Date.now() < until, "the task did not finish in time");
        await new Promise((r) => setTimeout(r, 1000));
      }
    };

    // 1. No pick: whatever the agent does, nothing is imported and the runs to choose from come back.
    const first = await runTask({ link: LINK });
    console.log("step 1:", JSON.stringify(first));
    assert.equal(first.status, "needs_input", JSON.stringify(first));
    assert.deepEqual([...first.choose.runs].sort(), [A, B]);
    assert.ok(!existsSync(join(home, "tickets", "E2E-1")), "nothing may be imported before a pick");

    // 2. The pick: only that run lands, with its clip.
    const second = await runTask({ link: LINK, runs: [B] });
    console.log("step 2:", JSON.stringify(second));
    assert.equal(second.status, "done", JSON.stringify(second));
    assert.deepEqual(second.imported.runs, [B]);
    assert.deepEqual(readdirSync(join(home, "tickets", "E2E-1")).filter((n) => !n.endsWith("-publish.json")).sort(), [`${B}-run.json`, `${B}.webm`]);
    assert.deepEqual(readdirSync(join(home, "import")), [], "the staging folder is gone");
    const marker = JSON.parse(readFileSync(join(home, "tickets", "E2E-1", `${B}-publish.json`), "utf8"));
    assert.equal(marker.remote.url, LINK);
  } finally { srv.close(); }
});
