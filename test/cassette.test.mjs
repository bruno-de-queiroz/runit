import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, rmSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { exportCassette, headerErrors, inputsOf, inspectCassette, lintFlowHelpers, listCassettes, matchCassette, pluginCassettes, shareFindings, SECTIONS } from "../lib/cassette.mjs";
import { main } from "../lib/cli/main.mjs";

const keep = process.env.RUNIT_HOME;
after(() => { if (keep === undefined) delete process.env.RUNIT_HOME; else process.env.RUNIT_HOME = keep; });
const tmp = (p) => mkdtempSync(join(tmpdir(), `runit-${p}-`));
const home = () => { const h = tmp("home"); process.env.RUNIT_HOME = h; return h; };
const TEMPLATE = join(pluginCassettes(), "_template");

// A valid cassette folder named `name` under `root`; `header` overrides keys, `files` adds or replaces files.
function make(root, name, header = {}, files = {}) {
  const d = join(root, name);
  mkdirSync(d, { recursive: true });
  const h = { cassette: name, client: name, summary: "s", version: "1.0.0", match: { hosts: [`app.${name}.example.com`] }, ...header };
  writeFileSync(join(d, "cassette.json"), JSON.stringify(h));
  writeFileSync(join(d, "cassette.md"), SECTIONS.map((s) => `## ${s}\nx\n`).join("\n"));
  for (const [f, c] of Object.entries(files)) writeFileSync(join(d, f), c);
  return d;
}

test("the shipped template is valid once copied to a folder with its name, and is not listed itself", () => {
  assert.deepEqual(inspectCassette(TEMPLATE, "client-name").errors, []);
  home();
  assert.ok(!listCassettes().some((c) => c.name.startsWith("_")));
  assert.deepEqual(shareFindings(inspectCassette(TEMPLATE, "client-name")), []);
});

test("the header has fixed keys and checked values", () => {
  const ok = { cassette: "acme", client: "Acme", summary: "s", version: "1.2.3", match: { hosts: ["app.acme.example.com"] } };
  assert.deepEqual(headerErrors(ok, "acme"), []);
  const bad = (patch, re) => assert.match(headerErrors({ ...ok, ...patch }, "acme").join("\n"), re);
  bad({ extra: 1 }, /unknown key "extra"/);
  bad({ cassette: "other" }, /folder name "acme"/);
  bad({ version: "1.0" }, /version/);
  bad({ client: "" }, /"client"/);
  bad({ match: { hosts: [] } }, /match\.hosts/);
  bad({ match: { hosts: ["*.com"] } }, /invalid host pattern/);
  bad({ neverHosts: "x" }, /neverHosts/);
  bad({ inputs: { project: { label: "P", bogus: 1 } } }, /inputs\.project\.bogus/);
  assert.deepEqual(headerErrors({ ...ok, inputs: { other: {}, region: { label: "Region", plural: "Regions", hint: "One or more", default: "eu", required: true, list: false } } }, "acme"), []);
  bad({ inputs: { Bad: {} } }, /inputs\.Bad is not a usable name/);
  bad({ inputs: { env: {} } }, /inputs\.env is not a usable name/);
  bad({ inputs: Object.fromEntries(Array.from({ length: 9 }, (_, n) => [`p${n}`, {}])) }, /at most 8/);
  bad({ inputs: { a: { label: "x".repeat(41) } } }, /inputs\.a\.label/);
  bad({ inputs: { a: { list: "yes" } } }, /inputs\.a\.list/);
  bad({ inputs: [] }, /named parameters/);
  assert.match(headerErrors([], "acme")[0], /one JSON object/);
});

test("a cassette folder is refused for links, saved logins, missing sections and risky flow helpers", () => {
  const root = tmp("c");
  const d = make(root, "acme", {}, { "flowHelpers.js": "(h) => ({ ops: { go: async () => h.page.click('a') }, checks: [], loadWaitMs: 1 })\n" });
  assert.deepEqual(inspectCassette(d).errors, []);
  symlinkSync("/etc", join(d, "link"));
  writeFileSync(join(d, "x-storage-state.json"), "{}");
  const errs = inspectCassette(d).errors.join("\n");
  assert.match(errs, /link: a link/);
  assert.match(errs, /saved browser login/);
  writeFileSync(join(make(root, "b"), "cassette.md"), "## Identity\n");
  assert.match(inspectCassette(join(root, "b")).errors.join("\n"), /missing the section "## Locale"/);
  assert.match(inspectCassette(join(root, "nothing")).errors.join("\n"), /cassette.json: missing/);
  for (const bad of ["page.request.get(u)", "require('fs')", "process.env.X", "await import('x')", "eval('1')", "new Function('1')", "browser.context()", "storageState"]) {
    assert.equal(lintFlowHelpers(`const a = 1;\n${bad}\n`).length, 1, bad);
  }
  assert.deepEqual(lintFlowHelpers("await page.getByRole('button').click();\n"), []);
});

test("cassettes are read from the plugin, the user folder and each source, and a name in two places is refused in both", () => {
  const h = home(), src = tmp("src");
  make(join(h, "cassettes"), "mine");
  make(src, "theirs");
  make(src, "mine");
  mkdirSync(join(src, "docs")); // a folder without a cassette.json is not a cassette
  writeFileSync(join(h, "sources.json"), JSON.stringify({ sources: [{ name: "co", kind: "path", path: src }] }));
  const all = listCassettes();
  assert.deepEqual(all.map((c) => `${c.name}@${c.origin}`).sort(), ["mine@source co", "mine@user", "theirs@source co"]);
  assert.deepEqual(all.filter((c) => c.errors.length).map((c) => c.origin).sort(), ["source co", "user"]);
  assert.match(all.find((c) => c.name === "mine").errors[0], /also in/);
});

test("matching is by host only: best score, tie, none, neverHosts, invalid ones ignored", () => {
  const root = tmp("m");
  const c = (name, hosts, extra = {}) => inspectCassette(make(root, name, { match: { hosts }, ...extra }));
  const wide = c("wide", ["*.example.com"]), exact = c("exact", ["app.example.com"]), pr = c("pr", ["pr-*.example.com"]), twin = c("twin", ["pr-*.example.com"]);
  const never = c("never", ["*.example.com"], { neverHosts: ["app.example.com"] });
  const broken = inspectCassette(make(root, "broken", { match: { hosts: ["app.example.com"] }, extra: 1 }));
  const table = [
    ["https://app.example.com/x", [wide, exact, broken], "one", ["exact"]],
    ["https://app.example.com/x", [wide, exact, never], "never", ["never"]],
    ["https://shop.example.com", [wide, exact], "one", ["wide"]],
    ["https://pr-12.example.com", [wide, pr], "one", ["pr"]],
    ["https://pr-12.example.com", [pr, twin], "tie", ["pr", "twin"]],
    ["https://app.example.com", [never], "never", ["never"]],
    ["https://shop.example.com", [never], "one", ["never"]],
    ["https://other.org", [wide, exact], "none", []],
    ["not a url", [wide], "none", []],
  ];
  for (const [env, set, kind, names] of table) {
    const m = matchCassette(env, set);
    assert.equal(m.kind, kind, env);
    assert.deepEqual(m.best.map((x) => x.name).sort(), names, env);
  }
});

test("matches from different places are a tie, so a new source cannot take a host with a more specific pattern", () => {
  const root = tmp("o");
  const mk = (name, hosts, origin) => ({ ...inspectCassette(make(root, name, { match: { hosts } })), origin });
  const m = matchCassette("https://app.example.com", [mk("trusted", ["*.example.com"], "plugin"), mk("newer", ["app.example.com"], "source x")]);
  assert.deepEqual([m.kind, m.best.map((c) => c.name).sort()], ["tie", ["newer", "trusted"]]);
  assert.equal(matchCassette("https://app.example.com", [mk("a", ["*.example.com"], "user"), mk("b", ["app.example.com"], "user")]).kind, "one");
});

test("a malformed header does not stop the list that would show it, and a cassette folder is never read through a link", async () => {
  const h = home();
  make(join(h, "cassettes"), "odd", { match: { hosts: "app.example.com" } });
  const bigTarget = join(tmp("t"), "big.md");
  writeFileSync(bigTarget, "x".repeat(2 * 1024 * 1024));
  const d = make(join(h, "cassettes"), "linked");
  rmSync(join(d, "cassette.md"));
  symlinkSync(bigTarget, join(d, "cassette.md"));
  const o = [];
  assert.equal(await main(["cassette", "list"], { log: (x) => o.push(x), error: () => {} }), 0);
  assert.match(o.join("\n"), /odd {2}INVALID/);
  assert.match(o.join("\n"), /cassette\.md: not a plain file/);
});

test("the share scan reports kind and place, never the value, for contacts, tokens, ids and ticket keys", () => {
  const d = make(tmp("s"), "acme", {}, { "flowHelpers.js": "// ask jane.doe@corp.example about PJM-123\nconst t = 'ghp_abcdefghijklmnop12345';\n// id 3f2b8c1e-1111-4222-8333-444455556666\n" });
  const f = shareFindings(inspectCassette(d));
  assert.deepEqual(f.map((x) => x.replace(/^[^:]+:/, "")).sort(), ["1: looks like a ticket key", "1: looks like an email address", "2: looks like a token or key", "3: looks like an id"].sort());
  assert.ok(!f.join("").includes("jane.doe"));
});

test("ordinary content is not mistaken for private data", () => {
  const d = make(tmp("fp"), "acme", {}, { "flowHelpers.js": "// dates use ISO-8601 and UTF-8, hashes SHA-256; react@18.2.0; const skeletonLoader = 1; skipTo('x')\n" });
  assert.deepEqual(shareFindings(inspectCassette(d)), []);
});

test("export copies a valid cassette, refuses an invalid one, and replaces a folder only with force", () => {
  const c = inspectCassette(make(tmp("e"), "acme", {}, { "flowHelpers.js": "// ok\n(h) => ({ ops: {}, checks: [], loadWaitMs: 1 })\n" }));
  const to = tmp("to");
  const dest = exportCassette(c, to);
  assert.deepEqual(["cassette.json", "cassette.md", "flowHelpers.js"].map((f) => existsSync(join(dest, f))), [true, true, true]);
  assert.throws(() => exportCassette(c, to), /already exists/);
  writeFileSync(join(dest, "stale.txt"), "x");
  exportCassette(c, to, { force: true });
  assert.ok(!existsSync(join(dest, "stale.txt")));
  assert.throws(() => exportCassette({ ...c, errors: ["bad"] }, tmp("to")), /not valid/);
  assert.throws(() => exportCassette(c, join(c.dir, "..")), /overlap/);
  // a cassette inside a source folder of the same name: exporting into that folder would delete the whole source
  const src = tmp("w"), inner = inspectCassette(make(src, "acme"));
  assert.throws(() => exportCassette(inner, src, { force: true }), /overlap/);
  assert.throws(() => exportCassette(inner, inner.dir), /overlap/);
  assert.ok(existsSync(join(src, "acme", "cassette.json")));
});

test("cassette commands: list, match, validate and export through the CLI", async () => {
  const h = home();
  make(join(h, "cassettes"), "acme", { match: { hosts: ["app.acme.example.com"] } });
  const run = async (...a) => { const o = [], e = []; const code = await main(a, { log: (s) => o.push(s), error: (s) => e.push(s) }); return { code, out: o.join("\n"), err: e.join("\n") }; };
  assert.match((await run("cassette", "list")).out, /acme {2}v1\.0\.0 {2}user/);
  const m = await run("cassette", "match", "--env", "https://app.acme.example.com/p");
  assert.equal(m.code, 0);
  assert.match(m.out, /acme \(user\) applies/);
  assert.equal((await run("cassette", "match", "--env", "https://nowhere.example.org")).code, 1);
  assert.equal((await run("cassette", "match")).code, 2);
  assert.equal((await run("cassette", "validate")).code, 0);
  assert.equal((await run("cassette", "validate", "nope")).code, 2);
  const to = tmp("to");
  assert.equal((await run("cassette", "export", "acme", "--to", to)).code, 0);
  writeFileSync(join(h, "cassettes", "acme", "cassette.md"), readFileSync(join(h, "cassettes", "acme", "cassette.md"), "utf8") + "\nmail me at a.b@c.example\n");
  const unsafe = await run("cassette", "export", "acme", "--to", tmp("to2"), "--force");
  assert.equal(unsafe.code, 1);
  assert.match(unsafe.err, /not safe to share/);
  assert.equal((await run("cassette", "validate", "acme", "--for-share")).code, 1);
  assert.equal((await run("cassette")).code, 2);
});

test("a neverHosts rule still blocks when its cassette is otherwise invalid", () => {
  const root = tmp("nv");
  const bad = inspectCassette(make(root, "badnever", { match: { hosts: ["app.example.com"] }, neverHosts: ["prod.example.com"], extra: 1 }));
  assert.ok(bad.errors?.length || !bad.valid, "the fixture must be invalid");
  const m = matchCassette("https://prod.example.com/x", [bad]);
  assert.equal(m.kind, "never");
});

test("inputsOf: what a cassette asks for, with a label, and a list when it has a plural", () => {
  const c = { errors: [], header: { inputs: { project: { label: "Project", required: true }, identity: { label: "Team", plural: "Teams" }, locale: { default: "en" }, one: { plural: "Ones", list: false } } } };
  assert.deepEqual(inputsOf(c), [
    { name: "project", label: "Project", required: true, list: false },
    { name: "identity", label: "Team", plural: "Teams", required: false, list: true },
    { name: "locale", label: "Locale", default: "en", required: false, list: false },
    { name: "one", label: "One", plural: "Ones", required: false, list: false },
  ]);
  assert.deepEqual(inputsOf({ errors: ["x"], header: c.header }), []);
  assert.deepEqual(inputsOf({ errors: [], header: {} }), []);
});

test("a cassette chosen up front replaces the match by host, but never lifts a forbidden host", () => {
  const mk = (name, hosts, extra = {}, errors = []) => ({ name, origin: "user", errors, header: { match: { hosts }, ...extra } });
  const a = mk("a", ["app.a.example.com"]), b = mk("b", ["app.b.example.com"]), bad = mk("bad", ["x.example.com"], {}, ["broken"]), shut = mk("shut", ["z.example.com"], { neverHosts: ["prod.a.example.com"] });
  const all = [a, b, bad, shut];
  assert.equal(matchCassette("https://app.a.example.com", all).best[0].name, "a");
  assert.equal(matchCassette("https://app.a.example.com", all, "b").best[0].name, "b");
  assert.equal(matchCassette("https://anything.example.org", all, "b").kind, "one");
  assert.equal(matchCassette("https://app.a.example.com", all, "nope").kind, "unknown");
  assert.equal(matchCassette("https://app.a.example.com", all, "bad").kind, "invalid");
  assert.equal(matchCassette("https://prod.a.example.com", all, "a").kind, "never");
});

test("a cassette's parameters must be usable: unique labels, plain defaults, no names that clash with an object's own", () => {
  const h = (inputs) => headerErrors({ cassette: "x", client: "X", summary: "s", version: "1.0.0", match: { hosts: ["a.example.com"] }, inputs }, "x");
  assert.deepEqual(h({ project: { label: "Project", default: "São Paulo" } }), []);
  assert.ok(h({ team: { label: "Team" }, role: { label: "team" } }).some((e) => /same label/.test(e)));
  assert.ok(h({ a: { label: "<b>" } }).length);
  assert.ok(h({ a: { default: "x/y" } }).length);
  assert.ok(h({ constructor: {} }).length);
});
