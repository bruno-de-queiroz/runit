#!/usr/bin/env node
// Builds the recording flow: the core flow-helpers.js with a cassette's flowHelpers.js in its marked slot.
// Usage: node scripts/compose-flow.mjs --out <flow.js> [--cassette <name>]
// Without --cassette the flow is generic. With one, the cassette must be valid (cassette validate). Prints the ops the flow now has.
// runit never runs the cassette's code here: it only copies the text and lists the names that look like ops.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { listCassettes } from "../../../lib/cassette.mjs";
import { isMain } from "../../../lib/is-main.mjs";

const CORE = fileURLToPath(new URL("./flow-helpers.js", import.meta.url));
const SLOT = /\(\/\*cassette:begin\*\/[\s\S]*?\/\*cassette:end\*\/\)/;
// Op names as they are written in the text (the file is the authority; this is only the list the agent is shown).
export const opNames = (src) => [...src.matchAll(/^[ \t]{2,8}(?:(\w+):\s*async\b|async\s+(\w+)\s*\()/gm)].map((m) => m[1] ?? m[2]);

// The flow text and the ops it has. `cassette` is an inspected cassette (lib/cassette.mjs) or null.
export function compose(core, cassette = null, read = (p) => readFileSync(p, "utf8")) {
  const coreOps = core.slice(core.indexOf("const ops = {"), core.indexOf("// ---------- cassette"));
  const base = { core: opNames(coreOps), cassette: [], checks: [], notes: "" };
  if (!cassette) return { text: core, ...base };
  if (cassette.errors.length) throw new Error(`${cassette.name} is not valid: ${cassette.errors[0]}`);
  if (!cassette.files.includes("flowHelpers.js")) return { text: core, ...base, note: `${cassette.name} has no flowHelpers.js: generic flow` };
  const full = read(join(cassette.dir, "flowHelpers.js"));
  const lead = full.match(/^(\s*\/\/[^\n]*\n)*/)[0];
  const src = full.slice(lead.length).trim().replace(/[;\s]+$/, "");
  if (!SLOT.test(core)) throw new Error("the core flow has no cassette slot");
  // Newlines around the expression, so a trailing line comment in it cannot swallow the closing marker.
  const text = core.replace(SLOT, () => `(/*cassette:begin*/\n${src}\n/*cassette:end*/)`);
  const names = opNames(src), clash = names.filter((n) => base.core.includes(n));
  if (clash.length) throw new Error(`${cassette.name}: op ${clash.join(", ")} would replace a core op`);
  const checks = [...(src.match(/checks\s*[:=]\s*\[([^\]]*)\]/)?.[1] ?? "").matchAll(/['"](\w+)['"]/g)].map((m) => m[1]);
  return { text, ...base, cassette: names, checks, notes: lead.replace(/^\s*\/\/ ?/gm, "").trim() };
}

if (isMain(import.meta.url)) {
  const { values } = parseArgs({ options: { out: { type: "string" }, cassette: { type: "string" } } });
  if (!values.out) { console.error("usage: compose-flow.mjs --out <flow.js> [--cassette <name>]"); process.exit(2); }
  try {
    const c = values.cassette ? listCassettes().find((x) => x.name === values.cassette) : null;
    if (values.cassette && !c) throw new Error(`no cassette named "${values.cassette}" (cassette list shows them)`);
    const r = compose(readFileSync(CORE, "utf8"), c);
    mkdirSync(dirname(values.out), { recursive: true });
    writeFileSync(values.out, r.text);
    console.log(`wrote ${values.out}`);
    if (r.note) console.log(r.note);
    console.log(`core ops: ${r.core.join(", ")}`);
    console.log(`cassette ops${c ? ` (${c.name})` : ""}: ${r.cassette.join(", ") || "(none)"}${r.checks.length ? `; checks: ${r.checks.join(", ")}` : ""}`);
    if (r.notes) console.log(`\nthe cassette's own notes on its ops (arguments):\n${r.notes}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
