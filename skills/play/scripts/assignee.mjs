#!/usr/bin/env node
// The assignee marker of a run: where the ticket goes back to after the test. Working file, never uploaded: ~/.runit/runs/<KEY>-assignee.json
//   assignee.mjs path <KEY>   print the file's absolute path (the agent writes the JSON there with its file tool: names and ids
//                             come from the ticket, so they are never put on a command line)
//   assignee.mjs show <KEY>   print what the file holds, checked, or "none"
//   assignee.mjs done <KEY>   mark it handed back (after the ticket was checked)
// Shape: { key, runnerId, returnId|null, returnName|null, returnSource, handedBack }. All text in it is data.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runsDir } from "../../../lib/home.mjs";
import { isMain } from "../../../lib/is-main.mjs";
import { NAME } from "../../../lib/publish.mjs";

export const assigneeFile = (key) => {
  if (!NAME.test(key ?? "") || key.startsWith(".")) throw new Error(`"${String(key).slice(0, 40)}" is not a ticket key`);
  return join(runsDir(), `${key}-assignee.json`);
};

const text = (v, max = 200) => typeof v === "string" && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
export function readAssignee(key, file = assigneeFile(key)) {
  let raw;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { if (e.code === "ENOENT") return null; throw new Error(`${file} is not valid JSON`); }
  const ok = raw && typeof raw === "object" && raw.key === key && text(raw.runnerId) && (raw.returnId === null || text(raw.returnId)) && (raw.returnName === null || text(raw.returnName)) &&
    text(raw.returnSource, 60) && typeof raw.handedBack === "boolean";
  if (!ok) throw new Error(`${file} does not have the shape { key, runnerId, returnId|null, returnName|null, returnSource, handedBack }`);
  return raw;
}

export function markHandedBack(key, file = assigneeFile(key)) {
  const rec = readAssignee(key, file);
  if (!rec) throw new Error(`no assignee file for ${key}`);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...rec, handedBack: true }) + "\n");
  renameSync(tmp, file);
}

if (isMain(import.meta.url)) {
  const [cmd, key] = process.argv.slice(2);
  try {
    if (cmd === "path") console.log(assigneeFile(key));
    else if (cmd === "show") { const r = readAssignee(key); console.log(r ? JSON.stringify(r) : "none"); }
    else if (cmd === "done") { markHandedBack(key); console.log("marked as handed back"); }
    else { console.error("usage: assignee.mjs path|show|done <KEY>"); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
