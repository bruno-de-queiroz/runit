// cassette list|match|validate|export: what cassettes exist, which one fits an environment, and whether they are sound.
import { exportCassette, inputsOf, listCassettes, matchCassette, shareFindings } from "../../cassette.mjs";
import { UsageError } from "../usage.mjs";

const SUBS = "list | match --env <url> [--cassette <name>] | validate [<name>] [--for-share] | export <name> --to <folder> [--force]";
const line = (c) => `${c.name}  ${c.errors.length ? "INVALID" : `v${c.header.version}`}  ${c.origin}${Array.isArray(c.header?.match?.hosts) ? `  ${c.header.match.hosts.join(", ")}` : ""}`;

export default {
  summary: "List cassettes, match one to an environment, validate them, or export one to share",
  usage: SUBS,
  options: {
    env: { type: "string", hint: "url", help: "match: the environment about to be tested" },
    cassette: { type: "string", hint: "name", help: "match: use this cassette instead of matching by host (a host that must never be tested is still refused)" },
    "for-share": { type: "boolean", help: "validate: also check nothing private is in it (emails, tokens, ids, ticket keys)" },
    to: { type: "string", hint: "folder", help: "export: the folder to copy into, typically a clone of the shared repo" },
    force: { type: "boolean", help: "export: replace a folder of the same name" },
  },
  async run({ env, cassette, "for-share": share, to, force }, [sub, arg, ...extra], out) {
    if (extra.length) throw new UsageError("too many arguments");
    const all = listCassettes();
    const one = (n) => { const c = all.find((x) => x.name === n); if (!c) throw new UsageError(`no cassette named "${n}" (cassette list shows them)`); return c; };
    if (sub === "list") {
      if (arg) throw new UsageError("list takes no arguments");
      if (!all.length) out.log("no cassettes yet: add a source (source add) or record one");
      for (const c of all) { out.log(line(c)); for (const e of c.errors) out.log(`    problem: ${e}`); }
      return 0;
    }
    if (sub === "match") {
      if (arg || !env) throw new UsageError("match needs --env <url>");
      const m = matchCassette(env, all, cassette);
      if (!m.host) throw new UsageError(`not a valid URL: ${env.slice(0, 80)}`);
      if (m.kind === "never") { out.error(`${m.host} is a host that ${m.best.map((c) => `${c.name} (${c.origin})`).join(", ")} says must never be tested. Do not test it; stop and tell the runner.`); return 1; }
      if (m.kind === "unknown") throw new UsageError(`no cassette named "${cassette}" (cassette list shows them)`);
      if (m.kind === "invalid") { out.error(`${cassette} is not valid: ${all.find((x) => x.name === cassette).errors[0]}`); return 1; }
      if (m.kind === "one") {
        out.log(`${m.best[0].name} (${m.best[0].origin}) applies to ${m.host}. Instructions: ${JSON.stringify(m.best[0].dir + "/cassette.md")}`);
        for (const d of inputsOf(m.best[0])) out.log(`parameter ${d.label}${d.required ? " (required)" : ""}${d.list ? " (a list)" : ""}${d.default !== undefined ? `, default ${d.default}` : ""}${d.hint ? `: ${d.hint}` : ""}`);
      }
      else if (m.kind === "tie") out.log(`tie for ${m.host}: ${m.best.map((c) => `${c.name} (${c.origin})`).join(", ")}. Ask the runner which one.`);
      else out.log(`no cassette applies to ${m.host}. Ask the runner: pick one (cassette list), create one (/runit:record), or continue without.`);
      return m.kind === "none" ? 1 : 0;
    }
    if (sub === "validate") {
      const set = arg ? [one(arg)] : all;
      let bad = 0;
      for (const c of set) {
        const problems = [...c.errors, ...(share ? shareFindings(c) : [])];
        out.log(`${problems.length ? "FAIL" : "ok  "} ${c.name} (${c.origin})`);
        for (const p of problems) out.log(`     ${p}`);
        bad += problems.length ? 1 : 0;
      }
      if (!set.length) out.log("no cassettes to validate");
      return bad ? 1 : 0;
    }
    if (sub === "export") {
      if (!arg || !to) throw new UsageError("export needs a cassette name and --to <folder>");
      const c = one(arg), found = shareFindings(c);
      if (found.length) { for (const f of found) out.error(`  ${f}`); throw new Error(`${c.name} is not safe to share (see above)`); }
      out.log(`exported to ${exportCassette(c, to, { force })} (nothing was committed or pushed)`);
      return 0;
    }
    throw new UsageError(`unknown or missing subcommand; use: ${SUBS}`);
  },
};
