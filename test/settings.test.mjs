import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { defaults, normalize } from "../lib/config.mjs";
import { allowHost, applySettings, changeSettings, saveSettings, settingsView } from "../lib/settings.mjs";
import { acquire } from "../lib/lock.mjs";
import { runTask } from "../lib/agent/tasks.mjs";
import claude from "../lib/agent/claude.mjs";

const home = () => { const h = mkdtempSync(join(tmpdir(), "runit-set-")); process.env.RUNIT_HOME = h; return h; };

test("settings: the agent defaults are there, a partial agent block keeps the rest, bad values are refused", () => {
  assert.deepEqual(defaults().agent, { model: "haiku", fetchBudgetUsd: 1, postBudgetUsd: 0.1, playBudgetUsd: 5 });
  assert.equal(normalize({ agent: { model: "sonnet" } }).agent.fetchBudgetUsd, 1);
  for (const agent of [{ model: "-x" }, { model: "a b" }, { fetchBudgetUsd: 0 }, { fetchBudgetUsd: 51 }, { postBudgetUsd: "1" }]) assert.throws(() => normalize({ agent }), /agent\./, JSON.stringify(agent));
  assert.throws(() => normalize({ titlePrefix: "x".repeat(41) }), /titlePrefix/);
});

test("settings: a patch changes only what it names, with the same text forms as the setup flags", () => {
  const c = applySettings(defaults(), { storage: "https://s.example/f", ticketing: "https://t.example", ticketingTool: "mcp:tix", model: "sonnet", fetchBudget: "2.5", postBudget: 0.2, titlePrefix: "[X] " });
  assert.deepEqual([c.storage, c.ticketing.tool, c.agent, c.titlePrefix], [{ kind: "remote", url: "https://s.example/f" }, { kind: "mcp", name: "tix" }, { model: "sonnet", fetchBudgetUsd: 2.5, postBudgetUsd: 0.2, playBudgetUsd: 5 }, "[X] "]);
  assert.equal(applySettings(c, { ticketingTool: "" }).ticketing.tool, undefined, "an empty tool clears it");
  assert.equal(applySettings(c, { ticketing: "none" }).ticketing.tool, undefined, "no ticket system has no tool");
  assert.equal(applySettings(c, { model: "" }).agent.model, "haiku", "an empty model goes back to the default");
  assert.equal(applySettings(c, {}).agent.model, "sonnet");
});

test("settings: wrong input is refused with a reason and changes nothing", () => {
  const base = defaults();
  for (const [patch, re] of [[{ storage: "http://x" }, /not "local"/], [{ ticketingTool: "cli:x" }, /ticket system/], [{ ticketing: "x" }, /not "none"/], [{ model: "-rf" }, /model/], [{ model: "a b" }, /model/], [{ fetchBudget: "abc" }, /dollars/], [{ fetchBudget: "0" }, /dollars/], [{ postBudget: "99" }, /dollars/], [{ titlePrefix: "a\nb" }, /short text/], [{ nope: 1 }, /unknown setting/]]) {
    assert.throws(() => applySettings(base, patch), re, JSON.stringify(patch));
  }
});

test("settings: an error names the field it belongs to, and an empty storage or ticket system means not chosen", () => {
  for (const [patch, field] of [[{ storage: "http://x" }, "storage"], [{ ticketing: "x" }, "ticketing"], [{ ticketingTool: "cli:x" }, "ticketingTool"], [{ model: "-x" }, "model"], [{ fetchBudget: "abc" }, "fetchBudget"], [{ postBudget: "99" }, "postBudget"], [{ locale: "x y" }, "locale"], [{ titlePrefix: "a\nb" }, "titlePrefix"], [{ nope: 1 }, "nope"]]) {
    assert.throws(() => applySettings(defaults(), patch), (e) => e.field === field && !/nothing was saved/.test(e.message), JSON.stringify(patch));
  }
  const withBoth = applySettings(defaults(), { storage: "https://s.example/f", ticketing: "none" });
  const cleared = applySettings(withBoth, { storage: "", ticketing: " " });
  assert.deepEqual([cleared.storage, cleared.ticketing], [undefined, undefined]);
  assert.equal(settingsView(cleared).storage, "");
});

test("settings: saved to the settings file in one write, and shown back with defaults and range", async () => {
  const h = home();
  const saved = await saveSettings({ ticketing: "https://t.example", ticketingTool: "mcp:tix", fetchBudget: "3" });
  assert.equal(saved.agent.fetchBudgetUsd, 3);
  const file = JSON.parse(readFileSync(join(h, "config.json"), "utf8"));
  assert.deepEqual([file.ticketing.tool, file.agent.fetchBudgetUsd], [{ kind: "mcp", name: "tix" }, 3]);
  await assert.rejects(saveSettings({ model: "-x" }), /model/);
  assert.equal(JSON.parse(readFileSync(join(h, "config.json"), "utf8")).agent.model, "haiku", "a refused patch writes nothing");
  const v = settingsView(saved);
  assert.deepEqual([v.ticketing, v.ticketingTool, v.fetchBudget, v.defaults.fetchBudget, v.range], ["https://t.example", "mcp:tix", 3, 1, [0.01, 50]]);
  assert.equal(settingsView(null).model, "haiku");
});

test("settings: while another command holds the settings lock, a save or an allowed host is refused and writes nothing", async () => {
  const h = home();
  await saveSettings({ fetchBudget: "2" });
  const before = readFileSync(join(h, "config.json"), "utf8");
  const release = await acquire("config");
  try {
    await assert.rejects(saveSettings({ fetchBudget: "3" }, { waitMs: 0 }), /another runit command/);
    await assert.rejects(allowHost("qa.example.com", { waitMs: 0 }), /another runit command/);
    assert.equal(readFileSync(join(h, "config.json"), "utf8"), before, "nothing was written without the lock");
    assert.ok(existsSync(join(h, "state", "config.lock")), "the holder's lock is still there");
  } finally { release(); }
  assert.equal(await allowHost("qa.example.com", { waitMs: 0 }), true, "once released, it goes through");
});

test("settings: the model and the budgets reach the agent for import, restore and posting", async () => {
  const mirror = home();
  const config = { agent: { model: "sonnet", fetchBudgetUsd: 2, postBudgetUsd: 0.3 }, ticketing: { kind: "remote", url: "https://t.example", tool: { kind: "mcp", name: "tix" } } };
  let req;
  await runTask("import", { link: "https://x.test/a" }, { config, adapter: { name: "fake" }, mirror, execute: async (r) => { req = r; return { status: "failed", message: "x" }; } });
  assert.deepEqual([req.model, req.budgetUsd], ["sonnet", 2]);
  const dir = join(mirror, "ABC-1"); (await import("node:fs")).mkdirSync(dir, { recursive: true }); (await import("node:fs")).writeFileSync(join(dir, "r-summary.md"), "s");
  await runTask("summary", { key: "ABC-1", base: "r" }, { config, adapter: { name: "fake" }, mirror, execute: async (r) => { req = r; return { status: "failed", message: "x" }; } });
  assert.deepEqual([req.model, req.budgetUsd], ["sonnet", 0.3]);
  await runTask("import", { link: "https://x.test/a" }, { config: null, adapter: { name: "fake" }, mirror, execute: async (r) => { req = r; return { status: "failed", message: "x" }; } });
  assert.deepEqual([req.model, req.budgetUsd], ["haiku", 1], "no settings file: the defaults");
  const { args } = claude.command({ prompt: "p", schema: {}, tool: null, budgetUsd: 2, model: "sonnet" });
  assert.equal(args[args.indexOf("--model") + 1], "sonnet");
  assert.throws(() => claude.command({ prompt: "p", schema: {}, tool: null, budgetUsd: 1, model: "--dangerously" }), /model/);
});

test("the locale is no longer a setting: a cassette asks for it", () => {
  assert.throws(() => applySettings(defaults(), { locale: "en" }), /unknown setting/);
});

test("settings: one writer for setup and the page: a refused answer creates nothing, allowed hosts are added once", async () => {
  const h = home();
  await assert.rejects(changeSettings({ storage: "ftp://x" }, { addHosts: ["qa.example.com"] }), (e) => e.field === "storage");
  assert.equal(existsSync(join(h, "config.json")), false, "nothing was written for a wrong answer");
  await assert.rejects(changeSettings({}, { addHosts: ["*.com"] }), (e) => e.field === "allowedHosts");
  const { config, made } = await changeSettings({ storage: "local" }, { addHosts: ["qa.example.com", "qa.example.com"] });
  assert.deepEqual([config.storage, config.allowedHosts], [{ kind: "local" }, ["qa.example.com"]]);
  assert.ok(made.includes(join(h, "config.json")), "the folders and files it created are reported");
  assert.deepEqual(JSON.parse(readFileSync(join(h, "config.json"), "utf8")).allowedHosts, ["qa.example.com"]);
});
