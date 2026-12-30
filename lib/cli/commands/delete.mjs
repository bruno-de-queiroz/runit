// delete <KEY>: frees the local copy of a ticket. It lists what would go, then asks on the terminal; --yes answers for you.
// With no terminal and no --yes (the agent's shell) it only lists and deletes nothing. Same rules as the dashboard's Delete.
import { readConfig } from "../../config.mjs";
import { mirrorDir } from "../../home.mjs";
import { loadLocal } from "../../listing.mjs";
import { freeEntry, freeRunFiles, planEntry, planRunFiles } from "../../mirror.mjs";
import { hasRemote } from "../../publish.mjs";
import { baseName } from "../../platform.mjs";
import { isKey } from "../../url.mjs";
import { confirm } from "../prompt.mjs";
import { UsageError } from "../usage.mjs";

// Where the markers say a ticket is also held. runit cannot delete there: the agent can, if the user asks.
function remoteCopies(listing, key) {
  const seen = new Map();
  for (const r of listing.runs.find((k) => k.key === key)?.runs ?? []) {
    if (!hasRemote(r.publish)) continue;
    const m = r.publish.remote;
    seen.set(m.url ?? m.id, `${m.provider ? m.provider + " " : ""}${m.url ?? m.id}`);
  }
  return [...seen.values()];
}

const SHOWN = 20;

export default {
  summary: "Delete a ticket's local files (clips and screenshots only, or the whole entry)",
  usage: "<KEY> [--local] [--force] [--yes]",
  options: {
    local: { type: "boolean", help: "only the clips and screenshots; the run files and summaries stay" },
    force: { type: "boolean", help: "also delete what no remote copy is recorded for (gone for good)" },
    yes: { type: "boolean", help: "delete without asking on the terminal" },
  },
  async run({ local = false, force = false, yes = false }, [key, ...extra], out) {
    if (extra.length || !isKey(key)) throw new UsageError("give one ticket key, for example SC-1234");
    const remote = readConfig()?.storage?.kind !== "local";
    if (local && !remote) throw new UsageError("--local needs remote storage; with local storage use the whole-entry delete");
    const root = mirrorDir(), listing = await loadLocal(root);
    // With local storage nothing is held remotely, so the confirmation is the only guard.
    const opts = { force: force || !remote };
    const entry = listing.runs.find((k) => k.key === key);
    if (local && !entry) { out.error(`${key}: no such entry`); return 1; }
    const runs = local ? entry.runs.map((r) => r.runId) : [];
    const plans = local ? runs.map((id) => planRunFiles(listing, key, id, opts)) : [planEntry(listing, root, key, opts)];
    const refused = plans.find((p) => p.status !== 200);
    if (refused) {
      out.error(`${key}: ${refused.error}${refused.files?.length ? `: ${refused.files.join(", ")}` : ""}${refused.runs?.length ? ` (runs: ${refused.runs.join(", ")})` : ""}`);
      if (refused.status === 409) out.error("Publish first (or import the remote copy so it is recorded), or add --force if they are gone for good.");
      return 1;
    }
    const files = [...new Set(plans.flatMap((p) => p.files))], onlyHere = new Set(plans.flatMap((p) => p.localOnly ?? []));
    if (!files.length) { out.log(`${key}: nothing to delete`); return 0; }
    out.log(`${key}: ${files.length} file(s) ${yes ? "will be" : "would be"} deleted${local ? " (clips and screenshots)" : " (the whole entry)"}:`);
    for (const f of files.slice(0, SHOWN)) out.log(`  ${baseName(f)}${onlyHere.has(f) ? "   (only on this machine: no remote copy is recorded)" : ""}`);
    if (files.length > SHOWN) out.log(`  … and ${files.length - SHOWN} more${files.slice(SHOWN).some((f) => onlyHere.has(f)) ? " (some only on this machine)" : ""}`);
    for (const c of remoteCopies(listing, key)) out.log(`remote copy (runit never touches it): ${c}`);
    if (!yes) {
      if (!process.stdin.isTTY) { out.log("\nNothing was deleted: there is no terminal to ask on. Ask the user, then run the same command with --yes."); return 0; }
      if (!(await confirm(`\nDelete these ${files.length} file(s)?`))) { out.log("Nothing was deleted."); return 0; }
    }
    if (local) for (const id of runs) freeRunFiles(listing, key, id, opts);
    else freeEntry(listing, root, key, opts);
    out.log(`${key}: deleted ${files.length} file(s)`);
    for (const c of remoteCopies(listing, key)) out.log(`The remote copy is still there: ${c}. runit cannot delete it. If the user wants it gone too, ask them first, then the agent deletes it with its own tools.`);
    return 0;
  },
};
