#!/usr/bin/env node
// Writes one version into package.json and .claude-plugin/plugin.json (the release pipeline calls it with the next version).
// node scripts/set-version.mjs 1.2.3 [--root <folder>]
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "../lib/is-main.mjs";

export const FILES = ["package.json", ".claude-plugin/plugin.json"];
export function setVersion(version, root = fileURLToPath(new URL("..", import.meta.url))) {
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) throw new Error(`"${version}" is not a version like 1.2.3`);
  const done = FILES.map((f) => {
    const path = join(root, f), json = JSON.parse(readFileSync(path, "utf8"));
    json.version = version;
    return [path, JSON.stringify(json, null, 2) + "\n"];
  }); // everything parsed before anything is written
  for (const [path, text] of done) { writeFileSync(`${path}.tmp`, text); renameSync(`${path}.tmp`, path); }
}

if (isMain(import.meta.url)) {
  const [version, flag, root] = process.argv.slice(2);
  try { setVersion(version, flag === "--root" ? root : undefined); } catch (e) { console.error(e.message); process.exit(1); }
}
