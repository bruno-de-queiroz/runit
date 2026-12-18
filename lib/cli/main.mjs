#!/usr/bin/env node
// The runit command line: node lib/cli/main.mjs <command> [options]. Every command lives in lib/cli/commands/<name>.mjs and exports
// { summary, usage, options, run(values, positionals) -> exit code }. commands/*.md and the terminal front (cli/) both call this file.
// Exit codes: 0 done, 1 failed, 2 wrong usage.
import { parseArgs } from "node:util";
import { isMain } from "../is-main.mjs";
import cassette from "./commands/cassette.mjs";
import dashboard from "./commands/dashboard.mjs";
import del from "./commands/delete.mjs";
import doctor from "./commands/doctor.mjs";
import importCmd from "./commands/import.mjs";
import settings from "./commands/settings.mjs";
import setup from "./commands/setup.mjs";
import source from "./commands/source.mjs";
import record from "./commands/record.mjs";
import { UsageError } from "./usage.mjs";

export const COMMANDS = { setup, settings, doctor, import: importCmd, delete: del, dashboard, source, cassette, record };

const overview = () => ["usage: runit <command> [options]", "", ...Object.entries(COMMANDS).map(([n, c]) => `  ${n.padEnd(10)} ${c.summary}`), "", "runit <command> --help shows a command's options."].join("\n");
const detail = (name, c) => [`usage: runit ${name} ${c.usage}`, "", c.summary, "", ...Object.entries(c.options).map(([o, d]) => `  --${o}${d.type === "string" ? " <" + (d.hint ?? "value") + ">" : ""}  ${d.help}`)].join("\n");

export async function main(argv, out = console) {
  const [name, ...rest] = argv;
  if (!name || name === "help" || name === "--help" || name === "-h") { out.log(overview()); return name ? 0 : 2; }
  const c = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : null;
  if (!c) { out.error(`unknown command "${name}"\n\n${overview()}`); return 2; }
  try {
    const { values, positionals } = parseArgs({ args: rest, options: { help: { type: "boolean", short: "h" }, ...c.options }, allowPositionals: true });
    if (values.help) { out.log(detail(name, c)); return 0; }
    return await c.run(values, positionals, out);
  } catch (e) {
    if (e instanceof UsageError || e?.code?.startsWith?.("ERR_PARSE_ARGS")) { out.error(`${e.message}\n\n${detail(name, c)}`); return 2; }
    out.error(String(e?.message ?? e).split("\n")[0]);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
