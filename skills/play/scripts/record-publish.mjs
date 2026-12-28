#!/usr/bin/env node
// Records, next to a run's files, where its evidence is held remotely: `<run-id>-publish.json` in the same local folder as
// `<run-id>-run.json` (~/.runit/tickets/<KEY>/, see SKILL.md, Where files go). Local only, never uploaded. runit reads it to show
// whether a run reached remote storage and to link to files whose local copy was deleted. Only record what actually happened.
// The logic is in lib/publish.mjs; the schema is { remote: { provider, url, id, files: { <name>: { id, url } } }, doc: { url } }.
// Usage: record-publish.mjs <run.json>... [--provider <name>] [--url <folder link>] [--id <folder id>]
//          [--file <name>=<file id>]... [--file-url <name>=<file link>]... [--doc <link>]
//   Give every journey's run.json of the run: they share the folder, the document and the comment.
//   Each flag merges into what is already recorded and stamps the time; a flag you leave out is left as it was.
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { isMain } from "../../../lib/is-main.mjs";
import { recordPublish } from "../../../lib/publish.mjs";

const USAGE = "usage: record-publish.mjs <run.json>... [--provider <name>] [--url <folder link>] [--id <folder id>] [--file <name>=<file id>]... [--file-url <name>=<file link>]... [--doc <link>]";

// --file / --file-url "<name>=<value>" -> { <name>: { id | url } }, merged per name.
const filesOf = (ids, urls) => {
  const out = {};
  for (const [list, field] of [[ids, "id"], [urls, "url"]]) {
    for (const item of list) {
      const i = item.indexOf("=");
      if (i < 1 || i === item.length - 1) throw new Error(`"${item}" is not <name>=<value>`);
      (out[item.slice(0, i)] ??= {})[field] = item.slice(i + 1);
    }
  }
  return out;
};

if (isMain(import.meta.url)) {
  let values, positionals, patch;
  try {
    ({ values, positionals } = parseArgs({ allowPositionals: true, options: {
      provider: { type: "string" }, url: { type: "string" }, id: { type: "string" }, doc: { type: "string" },
      file: { type: "string", multiple: true }, "file-url": { type: "string", multiple: true },
    } }));
    const remote = values.url || values.id ? { provider: values.provider, url: values.url, id: values.id } : undefined;
    patch = { remote, files: filesOf(values.file ?? [], values["file-url"] ?? []), doc: values.doc };
  } catch (e) { console.error(`${e.message}\n${USAGE}`); process.exit(2); }
  if (!positionals.length || !(patch.remote || patch.doc || Object.keys(patch.files).length)) { console.error(USAGE); process.exit(2); }
  for (const r of positionals) {
    if (!existsSync(r)) { console.error(`not found: ${r}`); process.exit(1); }
    try { console.log(`recorded in ${basename(recordPublish(r, patch).file)}`); } catch (e) { console.error(e.message); process.exit(1); }
  }
}
