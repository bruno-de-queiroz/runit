#!/usr/bin/env node
// Tells the release pipeline whether anything the plugin ships changed since the last release tag. A commit type alone must not cut a
// release: a `fix:` that only touches the landing page, the README, the tests or the workflows changes nothing a user installs.
// node scripts/ships-changes.mjs        prints "true" or "false" (true when there is no tag yet)
import { execFileSync } from "node:child_process";
import { isMain } from "../lib/is-main.mjs";

// What does NOT ship: everything else does, so a new folder is released by default and a mistake here costs a release, never a missed one.
// panel/web is source: its built output panel/dist ships. package.json and the lockfile only carry the version and the maintainer tooling.
const NOT_SHIPPED = [/^docs\//, /^assets\//, /^test\//, /^\.github\//, /^\.claude\//, /^scripts\//, /^panel\/web\//, /^(README|PRODUCT|CLAUDE)\.md$/, /^LICENSE$/, /^\.gitignore$/, /^\.releaserc\.json$/, /^package(-lock)?\.json$/, /^tsconfig\.json$/, /^vite\.config\.ts$/];

export const shipsChanges = (files) => files.some((f) => !NOT_SHIPPED.some((re) => re.test(f)));

export function changedSinceLastRelease(git = (...a) => execFileSync("git", a, { encoding: "utf8" })) {
  let tag;
  try { tag = git("describe", "--tags", "--abbrev=0", "--match", "v*").trim(); } catch { return null; } // no release yet
  return git("diff", "--name-only", `${tag}..HEAD`).split("\n").filter(Boolean);
}

if (isMain(import.meta.url)) {
  const files = changedSinceLastRelease();
  console.log(files === null || shipsChanges(files) ? "true" : "false");
}
