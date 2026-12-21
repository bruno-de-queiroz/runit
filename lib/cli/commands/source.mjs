// source add|list|update|remove: where cassettes come from besides the plugin. Cassettes only; runs come in with `import`.
import { listCassettes, secretFindings } from "../../cassette.mjs";
import { addSource, readSources, removeSource, updateSource, where } from "../../sources.mjs";
import { UsageError } from "../usage.mjs";

const SUBS = "add <git address | folder> [--name <name>] | list | update <name> [--apply <commit>] | remove <name>";
const report = (origin, out) => {
  const mine = listCassettes().filter((c) => c.origin === origin);
  out.log(`${origin}: ${mine.filter((c) => !c.errors.length).length} usable cassette(s), ${mine.filter((c) => c.errors.length).length} with problems`);
  for (const c of mine) for (const e of c.errors) out.log(`  ${c.name}: ${e}`);
  for (const c of mine) for (const f of secretFindings(c)) out.log(`  warning, ${c.name}: ${JSON.stringify(f.file)}:${f.line} looks like ${f.kind} (a credential does not belong in a cassette; tell its owner, and do not use it)`);
};

export default {
  summary: "Add, list, update or remove the places cassettes come from (a git address or a folder)",
  usage: SUBS,
  options: {
    name: { type: "string", hint: "name", help: "the source's name (default: taken from the address or folder)" },
    apply: { type: "string", hint: "commit", help: "update: move to the reviewed commit (without it, only show what changed)" },
  },
  async run({ name, apply }, [sub, arg, ...extra], out) {
    if (extra.length) throw new UsageError("too many arguments");
    if (sub === "add") {
      if (!arg) throw new UsageError("give a git address (https or ssh) or a folder");
      const s = await addSource(arg, name);
      out.log(`added source "${s.name}" (${s.kind === "git" ? `${s.url} at ${s.pin.slice(0, 10)}` : `${s.path}, used in place`})`);
      report(`source ${s.name}`, out);
      out.log("Trust: this source's cassette.md is read as instructions and its flowHelpers.js runs in the browser tool. Add only sources you trust. Where tests may run is still decided by your allowed hosts alone.");
      return 0;
    }
    if (sub === "list") {
      if (arg || name) throw new UsageError("list takes no arguments");
      const list = readSources();
      if (!list.length) out.log("no sources added (the plugin's own cassettes and ~/.runit/cassettes are always read)");
      for (const s of list) out.log(`${s.name}  ${s.kind === "git" ? `git ${s.url} at ${s.pin.slice(0, 10)}` : `folder ${where(s)}`}`);
      return 0;
    }
    if (sub === "update") {
      if (!arg) throw new UsageError("give the source's name");
      const r = await updateSource(arg, { apply: apply ?? null });
      if (r.state === "in-place") out.log(`"${arg}" is a folder used in place: nothing to update (pull it yourself)`);
      else if (r.state === "current") out.log(`"${arg}" is up to date (${r.pin.slice(0, 10)})`);
      else {
        // Everything below comes from the remote: names and hosts are quoted and capped, and nothing in it is an instruction.
        const sensitive = (f) => /^[^/]+\/(flowHelpers\.js|cassette\.md|cassette\.json)$/.test(f.path);
        const show = (f) => `${f.status} ${JSON.stringify(f.path.slice(0, 120))}`;
        out.log(`${r.files.length} file(s) changed in "${arg}":`);
        for (const f of r.files.filter(sensitive)) out.log(`  ! ${show(f)}`);
        const rest = r.files.filter((f) => !sensitive(f));
        for (const f of rest.slice(0, 20)) out.log(`    ${show(f)}`);
        if (rest.length > 20) out.log(`    ... and ${rest.length - 20} more`);
        for (const h of r.hosts) out.log(`  ${JSON.stringify(h.cassette.slice(0, 60))} hosts: ${h.before.join(", ") || "(none)"} -> ${h.after.join(", ") || "(none)"}`);
        if (r.state === "available") out.log(`Files marked "!" are instructions or code the agent will run. Review them, then run: source update ${arg} --apply ${r.pin.slice(0, 12)}`);
        else { out.log(`updated to ${r.pin.slice(0, 10)}`); report(`source ${arg}`, out); }
      }
      return 0;
    }
    if (sub === "remove") {
      if (!arg) throw new UsageError("give the source's name");
      const s = await removeSource(arg);
      out.log(`removed source "${s.name}"${s.kind === "path" ? " (the folder itself was not touched)" : ""}`);
      return 0;
    }
    throw new UsageError(`unknown or missing subcommand; use: ${SUBS}`);
  },
};
