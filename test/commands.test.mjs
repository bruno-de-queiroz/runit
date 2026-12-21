import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { COMMANDS } from "../lib/cli/main.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const names = (dir, ext) => readdirSync(new URL(`../${dir}`, import.meta.url)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)).sort();

test("every CLI command has a plugin command file and a terminal module, and the reverse", () => {
  const cli = Object.keys(COMMANDS).sort();
  assert.deepEqual(names("commands", ".md"), cli);
  assert.deepEqual(names("cli/modules", ".sh"), cli);
});

test("a command file runs its own CLI command through the plugin root", () => {
  for (const name of Object.keys(COMMANDS)) {
    const md = read(`commands/${name}.md`);
    assert.match(md, new RegExp(String.raw`node "\$\{CLAUDE_PLUGIN_ROOT\}/lib/cli/main\.mjs" ${name}\b`), `${name}.md`);
    assert.match(md, /^description: .+/m);
    assert.match(read(`cli/modules/${name}.sh`), new RegExp(`main\\.mjs" ${name} `));
  }
});

test("only the user can trigger delete", () => {
  assert.match(read("commands/delete.md"), /^disable-model-invocation: true$/m);
  for (const name of Object.keys(COMMANDS).filter((n) => n !== "delete")) assert.doesNotMatch(read(`commands/${name}.md`), /disable-model-invocation/);
});

test("the skill and the panel only name CLI commands that exist", () => {
  const text = read("skills/play/SKILL.md") + read("skills/eject/SKILL.md") + read("skills/eject/references/setup.md") + read("skills/eject/references/write.md") + readdirSync(new URL("../panel/web/components", import.meta.url), { recursive: true }).filter((f) => /\.tsx$/.test(f)).map((f) => read(`panel/web/components/${f}`)).join("\n");
  for (const m of text.matchAll(/lib\/cli\/main\.mjs" (\w+)/g)) assert.ok(Object.hasOwn(COMMANDS, m[1]), m[1]);
  for (const m of text.matchAll(/\/runit:(\w+)/g)) assert.ok(existsSync(new URL(`../commands/${m[1]}.md`, import.meta.url)) || ["play", "eject"].includes(m[1]), `/runit:${m[1]}`);
});
