import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { GIT_QUIET, latestTag, readCache, readNotice, updateStatus } from "../lib/update.mjs";
import { manifest, newer } from "../lib/version.mjs";

const saved = process.env.RUNIT_NO_UPDATE_CHECK;
delete process.env.RUNIT_NO_UPDATE_CHECK;
after(() => { if (saved === undefined) delete process.env.RUNIT_NO_UPDATE_CHECK; else process.env.RUNIT_NO_UPDATE_CHECK = saved; });
const file = () => join(mkdtempSync(join(tmpdir(), "runit-upd-")), "state", "update.json");
const info = { version: "1.2.0", repository: "https://example.com/acme/runit" };

test("versions compare numerically; anything else is not newer", () => {
  assert.ok(newer("1.10.0", "1.9.9"));
  assert.ok(!newer("1.2.0", "1.2.0"));
  assert.ok(!newer("1.2.0-beta", "1.0.0"));
  assert.ok(!newer(undefined, "1.0.0"));
});

test("the latest release is the highest vX.Y.Z tag; other refs are ignored", () => {
  const out = ["a\trefs/tags/v1.2.0", "b\trefs/tags/v1.10.1", "c\trefs/tags/v1.9.0", "d\trefs/tags/nightly", "e\trefs/tags/v2.0.0-rc.1", "f\trefs/heads/main"].join("\n");
  assert.equal(latestTag(out), "1.10.1");
  assert.equal(latestTag(""), null);
});

test("it asks git once a day, saves even a failed answer, and never throws", async () => {
  const f = file(), asked = [];
  const ask = (v) => async (url) => { asked.push(url); if (v instanceof Error) throw v; return v; };
  const t0 = Date.parse("2026-12-14T10:00:00Z");
  let s = await updateStatus({ file: f, now: t0, info, ask: ask("x\trefs/tags/v1.3.0\n") });
  assert.deepEqual([s.latest, s.installed], ["1.3.0", "1.2.0"]);
  s = await updateStatus({ file: f, now: t0 + 3600_000, info, ask: ask(new Error("no")) });
  assert.equal(s.latest, "1.3.0"); assert.equal(asked.length, 1); // fresh answer: nobody asked
  s = await updateStatus({ file: f, now: t0 + 25 * 3600_000, info, ask: ask(new Error("offline")) });
  assert.equal(s.latest, null); assert.equal(asked.length, 2); // stale: asked, failed, saved as unknown
  assert.equal(readCache(f).latest, null);
  s = await updateStatus({ file: f, now: t0 + 26 * 3600_000, info: { ...info, repository: null }, force: true, ask: ask("never") });
  assert.equal(asked.length, 2); // no repository: nothing to ask
});

test("the session notice reads the saved answer only", async () => {
  const f = file();
  assert.equal(readNotice({ file: f, info }), null);
  await updateStatus({ file: f, info, ask: async () => "x\trefs/tags/v1.3.0\n" });
  assert.match(readNotice({ file: f, info }), /1\.3\.0 is available \(installed 1\.2\.0\)/);
  assert.equal(readNotice({ file: f, info: { ...info, version: "1.3.0" } }), null);
  writeFileSync(f, "{ broken");
  assert.equal(readNotice({ file: f, info }), null);
  process.env.RUNIT_NO_UPDATE_CHECK = "1";
  assert.equal(await updateStatus({ file: f, info }), null);
  delete process.env.RUNIT_NO_UPDATE_CHECK;
});

test("the manifest names an https repository and the hook runs without a network", () => {
  assert.match(manifest().repository, /^https:\/\//);
  assert.ok(readFileSync(new URL("../hooks/update-notice.mjs", import.meta.url), "utf8").includes("readNotice"));
});

test("the release lookup never asks the person anything", () => {
  assert.deepEqual([GIT_QUIET.GIT_TERMINAL_PROMPT, GIT_QUIET.GCM_INTERACTIVE], ["0", "never"]);
  assert.match(GIT_QUIET.GIT_SSH_COMMAND, /BatchMode=yes/);
});
