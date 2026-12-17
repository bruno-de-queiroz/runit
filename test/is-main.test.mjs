import assert from "node:assert/strict";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { run } from "../lib/exec.mjs";
import { isMain } from "../lib/is-main.mjs";

test("isMain compares real paths, so a symlinked folder still counts", async () => {
  const dir = mkdtempSync(join(tmpdir(), "runit-main-"));
  const real = join(dir, "real"), alias = join(dir, "alias");
  const { mkdirSync } = await import("node:fs");
  mkdirSync(real);
  symlinkSync(real, alias, "dir");
  const lib = pathToFileURL(join(import.meta.dirname, "../lib/is-main.mjs")).href;
  writeFileSync(join(real, "s.mjs"), `import { isMain } from ${JSON.stringify(lib)}; console.log(isMain(import.meta.url));`);
  assert.equal((await run(process.execPath, [join(alias, "s.mjs")])).stdout.trim(), "true");
  assert.equal(isMain(import.meta.url, join(real, "s.mjs")), false);
  assert.equal(isMain(import.meta.url, null), false);
});
