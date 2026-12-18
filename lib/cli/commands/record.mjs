// record init|render: the file side of teaching runit a new client. The exploring is the agent's (commands/record.md); this command
// only creates the cassette folder under the data folder and turns the agent's facts.json into cassette.md.
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { headerErrors, inspectCassette, listCassettes, NAME } from "../../cassette.mjs";
import { emptyFacts, factsErrors, GENERATED, renderCassetteMd, withCurrentMarker } from "../../facts.mjs";
import { userCassettesDir } from "../../home.mjs";
import { UsageError } from "../usage.mjs";

const SUBS = "init <name> --host <pattern>... [--never-host <pattern>...] [--client <name>] [--summary <text>] | render <name> [--version <x.y.z>]";
const write = (path, data) => { const tmp = `${path}.${process.pid}.tmp`; rmSync(tmp, { force: true }); writeFileSync(tmp, data, { flag: "wx" }); renameSync(tmp, path); };
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const json = (v) => JSON.stringify(v, null, 2) + "\n";

export default {
  summary: "Start a new cassette for a client, or turn its facts.json into cassette.md",
  usage: SUBS,
  options: {
    client: { type: "string", hint: "name", help: "init: the client's name (default: the cassette name; edit cassette.json later)" },
    summary: { type: "string", hint: "text", help: "init: one line on what the product is (default: a placeholder; edit cassette.json later)" },
    host: { type: "string", multiple: true, hint: "pattern", help: "init: a host the cassette applies to (a * stays inside one label)" },
    "never-host": { type: "string", multiple: true, hint: "pattern", help: "init: a host that must never be tested (production)" },
    version: { type: "string", hint: "x.y.z", help: "render: set the cassette's version (it must be higher than the current one; raise it when the facts changed)" },
  },
  async run({ client, summary, host, "never-host": never, version }, [sub, name, ...extra], out) {
    if (extra.length) throw new UsageError("too many arguments");
    if (!["init", "render"].includes(sub)) throw new UsageError(`unknown or missing subcommand; use: ${SUBS}`);
    if (!NAME.test(name ?? "")) throw new UsageError(`${sub} needs a cassette name (lowercase letters, digits and "-")`);
    const dir = join(userCassettesDir(), name), file = (f) => join(dir, f);
    if (sub === "init") {
      if (!host?.length) throw new UsageError("init needs at least one --host");
      if (version !== undefined) throw new UsageError("--version belongs to render");
      const taken = listCassettes().find((c) => c.name === name);
      if (taken || existsSync(dir)) throw new Error(`a cassette named "${name}" already exists${taken ? ` (${taken.origin})` : ""}; pick another name, or edit its facts.json and run: record render ${name}`);
      const header = { cassette: name, client: client ?? name, summary: summary ?? "Not described yet.", version: "1.0.0", match: { hosts: host }, ...(never?.length ? { neverHosts: never } : {}) };
      const bad = headerErrors(header, name);
      if (bad.length) throw new Error(bad[0]);
      const build = join(userCassettesDir(), `.new-${name}-${process.pid}`); // built aside and renamed, so a failure leaves nothing behind
      try {
        rmSync(build, { recursive: true, force: true });
        mkdirSync(build, { recursive: true });
        write(join(build, "cassette.json"), json(header));
        write(join(build, "facts.json"), json(emptyFacts()));
        write(join(build, "cassette.md"), renderCassetteMd(header, emptyFacts()));
        renameSync(build, dir);
      } catch (e) { rmSync(build, { recursive: true, force: true }); throw e; }
      out.log(`created ${dir}\nWrite what you learn into ${JSON.stringify(file("facts.json"))} (fields: identity, locale, navigation, quirks, testData, neverDo, and e2e only when told to; each a list of one-line items), set "client" and "summary" in ${JSON.stringify(file("cassette.json"))} if they are still placeholders, then run: record render ${name}`);
      return 0;
    }
    if (!existsSync(dir) || !lstatSync(dir).isDirectory()) throw new Error(`no cassette "${name}" in ${userCassettesDir()}; render works on cassettes made with record init`);
    const read = (f) => { try { return JSON.parse(readFileSync(file(f), "utf8")); } catch (e) { throw new Error(`${f}: ${e.code === "ENOENT" ? "missing" : "not valid JSON"}`); } };
    const header = read("cassette.json"), facts = read("facts.json");
    if (client !== undefined || summary !== undefined || host?.length || never?.length) throw new UsageError("render takes only --version; edit cassette.json for the client, summary and hosts");
    let md = "";
    try { md = readFileSync(file("cassette.md"), "utf8"); } catch { /* a missing md is simply written */ }
    if (md && !withCurrentMarker(md).includes(GENERATED)) throw new Error(`${name}/cassette.md was written by hand, not generated: render would replace it. Move it away first if that is what you want.`);
    if (version !== undefined) {
      if (!/^\d+\.\d+\.\d+$/.test(version)) throw new UsageError("--version must look like 1.0.0");
      if (headerErrors(header, name).length === 0 && !newer(version, header.version)) throw new UsageError(`--version must be higher than ${header.version}`);
      header.version = version;
    }
    const bad = [...headerErrors(header, name), ...factsErrors(facts)];
    if (bad.length) { for (const b of bad) out.error(`  ${b}`); throw new Error(`nothing written: ${bad.length} problem${bad.length > 1 ? "s" : ""} above`); }
    if (version !== undefined) write(file("cassette.json"), json(header));
    write(file("cassette.md"), renderCassetteMd(header, facts));
    const left = inspectCassette(dir, name).errors;
    out.log(`${left.length ? "FAIL" : "ok  "} ${name}: cassette.md written from facts.json`);
    for (const e of left) out.log(`     ${e}`);
    return left.length ? 1 : 0;
  },
};
