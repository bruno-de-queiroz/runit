import { test } from "node:test";
import assert from "node:assert/strict";
import { changedSinceLastRelease, shipsChanges } from "../scripts/ships-changes.mjs";

test("only a change to what the plugin ships counts as a release", () => {
  for (const f of ["lib/doctor.mjs", "skills/eject/SKILL.md", "commands/record.md", "hooks/update-notice.mjs", "cassettes/_template/cassette.md", "cli/modules/record.sh", "panel/server.ts", "panel/dist/index.html", ".claude-plugin/plugin.json", ".mcp.json", "config/x.json", "newfolder/new.mjs"]) assert.ok(shipsChanges([f]), f);
  for (const f of ["docs/index.html", "assets/run.png", "test/record.test.mjs", ".github/workflows/release.yml", "scripts/set-version.mjs", "panel/web/components/atoms/Text.tsx", "README.md", "PRODUCT.md", "LICENSE", "package.json", "package-lock.json", ".releaserc.json", "tsconfig.json", "vite.config.ts", ".gitignore"]) assert.ok(!shipsChanges([f]), f);
  assert.ok(!shipsChanges([]));
  assert.ok(shipsChanges(["docs/index.html", "lib/facts.mjs"]), "one shipped file among others is enough");
});

test("the changed files come from the last release tag, and no tag means release", () => {
  const calls = [], answers = { describe: "v1.1.1\n", diff: "docs/index.html\nREADME.md\n" };
  assert.deepEqual(changedSinceLastRelease((...a) => { calls.push(a); return answers[a[0]]; }), ["docs/index.html", "README.md"]);
  assert.deepEqual(calls[1], ["diff", "--name-only", "v1.1.1..HEAD"]);
  assert.equal(changedSinceLastRelease(() => { throw new Error("no names"); }), null);
});
