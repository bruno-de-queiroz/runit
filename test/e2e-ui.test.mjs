// Browser test of the dashboard (the built panel/dist) in a real Chromium, driven with Playwright, against the real panel server with a fake agent.
// server with a scripted task runner (so it is fast, free and deterministic; the real agent is test/e2e-agent.test.mjs).
// Opt in, it needs a Playwright install and a Chromium:   RUNIT_E2E_UI=1 npm test   (or: npm run test:e2e-ui)
// Playwright is not a dependency of runit: it is found in the npx cache (where the recorder install puts it), or point
// RUNIT_PLAYWRIGHT_CORE at a playwright-core folder.
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createPanel } from "../panel/server.ts";

// A playwright-core whose own Chromium is installed (each version wants its own browser build).
const usable = (dir) => { try { return existsSync(createRequire(join(dir, "x.js"))("playwright-core").chromium.executablePath()); } catch { return false; } };
const findCore = () => {
  if (process.env.RUNIT_PLAYWRIGHT_CORE) return process.env.RUNIT_PLAYWRIGHT_CORE;
  const root = join(homedir(), ".npm", "_npx");
  if (!existsSync(root)) return null;
  return readdirSync(root).map((d) => join(root, d, "node_modules", "playwright-core")).filter(existsSync).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs).find(usable) ?? null;
};
const core = process.env.RUNIT_E2E_UI ? findCore() : null;
const skip = !process.env.RUNIT_E2E_UI ? "set RUNIT_E2E_UI=1 to run (needs playwright-core and a Chromium)" : !core ? "no playwright-core with an installed Chromium was found (set RUNIT_PLAYWRIGHT_CORE)" : false;

const LINK = "https://store.test/folder/1";
const gate = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; };
let browser, srv, base, handler = null, calls = [];

before(async () => {
  if (skip) return;
  const { chromium } = createRequire(join(core, "x.js"))("playwright-core");
  browser = await chromium.launch({ args: ["--no-sandbox"] });
  srv = createPanel({
    localDir: mkdtempSync(join(tmpdir(), "runit-ui-")), config: () => ({}), adapter: () => ({ name: "fake" }),
    runTask: (type, params, ctx) => { calls.push({ type, params }); return handler(type, params, ctx); },
  });
  srv.listen(0, "127.0.0.1"); await once(srv, "listening");
  base = `http://127.0.0.1:${srv.address().port}/`;
});
after(async () => { await browser?.close(); srv?.close(); });

// A fresh page with the Import dialog open. A task left running by an earlier test would block this one (one at a time): stop it first.
async function open() {
  calls = [];
  const t = (await (await fetch(base + "api/agent")).json()).task;
  if (t?.state === "running") {
    const token = (await (await fetch(base + "api/active")).json()).agentToken;
    await fetch(`${base}api/agent/${t.id}`, { method: "DELETE", headers: { origin: base.slice(0, -1), "x-runit-token": token } });
    for (let i = 0; i < 50 && (await (await fetch(base + "api/agent")).json()).task.state === "running"; i++) await new Promise((r) => setTimeout(r, 20));
  }
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  page.errors = []; page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(base);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  page.dlg = page.getByRole("dialog");
  page.importBtn = page.dlg.getByRole("button", { name: "Import", exact: true });
  return page;
}
const typeLink = (page, v = LINK) => page.dlg.getByLabel("Link").fill(v);
const shows = (page, text) => page.dlg.getByText(text).first().waitFor();

test("ui: the list is empty without runs, and Import needs a valid https link", { skip }, async () => {
  handler = async (type, params) => ({ status: "done", message: "Imported " + params.link });
  const page = await open();
  try {
    assert.ok(await page.importBtn.isDisabled(), "nothing to do without a link");
    await typeLink(page, "not a link"); assert.ok(await page.importBtn.isDisabled());
    await typeLink(page); await page.dlg.getByLabel("Link").press("Enter"); await shows(page, "Imported " + LINK);
    assert.deepEqual(calls.map((c) => c.params), [{ link: LINK }]);
    assert.equal(await page.dlg.getByText("Copy").count(), 0, "no sentence to copy");
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test("ui: several runs are one select with date and result; only the chosen run (or all) is sent", { skip }, async () => {
  const runs = ["R-a", "R-b", "R-c"];
  handler = async (type, params) => params.runs
    ? { status: "done", message: `Imported ${params.runs.join(", ")}`, imported: { runs: params.runs, clips: 0 } }
    : { status: "needs_input", message: "That folder holds 3 runs. Choose which to import.", choose: { runs, info: { "R-a": { startedAt: "2026-12-12T10:00:00Z", status: "FAIL" }, "R-b": { startedAt: "2026-12-07T09:30:00Z", status: "PASS" } } } };
  const page = await open();
  try {
    await typeLink(page); await page.importBtn.click();
    const pick = page.dlg.getByRole("combobox", { name: "Which run to import" }); await pick.waitFor();
    const go = page.dlg.getByRole("button", { name: "Import", exact: true });
    assert.ok(await go.isDisabled(), "nothing starts until a run is chosen");
    await pick.click();
    const opts = await page.getByRole("option").allTextContents();
    assert.match(opts[0], /2026.*Fail.*R-a/); assert.match(opts[1], /2026.*Pass.*R-b/); assert.equal(opts[2], "R-c"); assert.equal(opts[3], "All 3 runs");
    await page.getByRole("option", { name: /R-b/ }).click(); await go.click(); await shows(page, "Imported R-b");
    assert.deepEqual(calls.map((c) => c.params.runs), [undefined, ["R-b"]]);
    calls = []; await page.dlg.getByRole("button", { name: "Close" }).click(); await page.getByRole("button", { name: "Import", exact: true }).click();
    await typeLink(page); await page.importBtn.click(); await pick.waitFor(); await pick.click(); await page.getByRole("option", { name: "All 3 runs" }).click(); await go.click(); await shows(page, "Imported R-a, R-b, R-c");
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test("ui: the agent's questions are answered (choices and free text) and the answers go back", { skip }, async () => {
  handler = async (type, params) => params.answers
    ? { status: "done", message: `Answered ${params.answers.map((a) => `${a.id}=${a.answer}`).join(" ")}` }
    : { status: "needs_input", message: "I need two answers.", questions: [{ id: "which", text: "Which folder?", options: ["one", "two"] }, { id: "name", text: "What is it called?" }] };
  const page = await open();
  try {
    await typeLink(page); await page.importBtn.click();
    const go = page.dlg.getByRole("button", { name: "Answer and continue" }); await go.waitFor();
    assert.ok(await go.isDisabled(), "every question must be answered first");
    await page.dlg.getByRole("combobox", { name: "Which folder?" }).click(); await page.getByRole("option", { name: "two" }).click();
    await page.dlg.getByLabel("What is it called?").fill("abc"); await go.click(); await shows(page, "Answered which=two name=abc");
    assert.deepEqual(calls.at(-1).params.answers, [{ id: "which", answer: "two" }, { id: "name", answer: "abc" }]);
  } finally { await page.close(); }
});

test("ui: a running task shows progress and can be stopped; closing the dialog does not lose it", { skip }, async () => {
  const g = gate();
  handler = async (type, params, { signal, onEvent }) => { onEvent({ type: "progress", text: "step one" }); await new Promise((r) => signal.addEventListener("abort", r)); return { status: "failed", message: "stopped" }; };
  const page = await open();
  try {
    await typeLink(page); await page.importBtn.click();
    await shows(page, "step one"); assert.ok(await page.importBtn.isDisabled(), "one task at a time");
    await page.dlg.getByRole("button", { name: "Close" }).click(); await page.getByRole("button", { name: "Import", exact: true }).click();
    await shows(page, "step one"); // found again from the server
    await page.dlg.getByRole("button", { name: "Stop" }).click(); await shows(page, "stopped");
  } finally { g.go(); await page.close(); }
});

test("ui: a failure and a login request are shown as plain text; only https result links are offered", { skip }, async () => {
  const evil = "<img src=x onerror=\"window.__x=1\"> <b>bold</b>";
  for (const answer of [{ status: "needs_login", message: evil, login: { how: "Log in first." } }, { status: "failed", message: evil }, { status: "done", message: "ok", link: "javascript:alert(1)" }]) {
    handler = async () => answer;
    const page = await open();
    try {
      await typeLink(page); await page.importBtn.click(); await page.dlg.getByText(answer.status === "done" ? "ok" : "<img src=x", { exact: false }).first().waitFor();
      assert.equal(await page.dlg.locator("img, b").count(), 0, "no element was made from the text");
      assert.equal(await page.dlg.getByRole("link", { name: "Open" }).count(), 0, "no link without https");
      assert.equal(await page.evaluate(() => window.__x), undefined);
    } finally { await page.close(); }
  }
});

test("ui: the settings page shows the values, saves only what changed, and says which field is refused", { skip }, async () => {
  const dataHome = mkdtempSync(join(tmpdir(), "runit-ui-home-")), before = process.env.RUNIT_HOME;
  process.env.RUNIT_HOME = dataHome;
  const { saveSettings } = await import("../lib/settings.mjs");
  await saveSettings({ storage: "https://s.example/f", storageTool: "cli:gws", ticketing: "none" });
  const own = createPanel({ localDir: join(dataHome, "tickets") });
  own.listen(0, "127.0.0.1"); await once(own, "listening");
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const onDisk = () => JSON.parse(readFileSync(join(dataHome, "config.json"), "utf8"));
  const save = page.getByRole("button", { name: "Save" });
  try {
    await page.goto(`http://127.0.0.1:${own.address().port}/`);
    const link = page.getByRole("link", { name: "Settings" }); assert.equal((await link.textContent()).trim(), "", "an icon, no text");
    await link.click(); assert.match(page.url(), /\/settings$/);
    await page.getByLabel("Model").waitFor();
    assert.equal(await page.getByLabel("Model").inputValue(), "haiku"); assert.equal(await page.getByLabel("Evidence goes to").inputValue(), "https://s.example/f");
    assert.ok(await save.isDisabled(), "nothing to save yet");
    await page.getByLabel("Model").fill("sonnet"); await page.getByLabel("Import and restore").fill("abc"); await save.click();
    await page.getByText(/dollars/).waitFor();
    assert.equal(await page.getByLabel("Import and restore").getAttribute("aria-invalid"), "true");
    assert.equal(await page.getByLabel("Model").getAttribute("aria-invalid"), null, "only the wrong field is marked");
    assert.equal(onDisk().agent.model, "haiku", "a refused save writes nothing");
    await page.getByLabel("Import and restore").fill("2"); await page.getByLabel("Publish with").fill(""); await save.click();
    await page.getByText("Saved.").waitFor();
    assert.deepEqual([onDisk().agent, onDisk().storage.tool], [{ model: "sonnet", fetchBudgetUsd: 2, postBudgetUsd: 0.1, playBudgetUsd: 5 }, undefined]);
    assert.deepEqual(errs, []);
  } finally { await page.close(); own.close(); if (before === undefined) delete process.env.RUNIT_HOME; else process.env.RUNIT_HOME = before; }
});
