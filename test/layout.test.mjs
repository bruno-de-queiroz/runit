import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));

test("the plugin is named runit and its version matches package.json", () => {
  const plugin = json(".claude-plugin/plugin.json"), pkg = json("package.json");
  assert.equal(plugin.name, "runit");
  assert.equal(plugin.version, pkg.version);
});
