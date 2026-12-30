// The runner's settings in one place: what `runit settings` and the dashboard's settings page read and change. Everything here is a
// choice (never a credential). The values come as text, the same forms the setup flags take, so the terminal and the page share one parser.
import { writeConfig, defaults, BUDGET_RANGE, AGENT_DEFAULTS, validBudget, validModel, validTitlePrefix } from "./config.mjs";
import { withLock } from "./lock.mjs";
import { validHostGlob } from "./glob.mjs";
import { ensureLocal, settingsToChange, storageFrom, ticketingFrom, toolFrom } from "./setup.mjs";

const budget = (name, v) => {
  const n = typeof v === "number" ? v : /^\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : NaN;
  if (!validBudget(n)) throw new Error(`${name} must be a number of dollars between ${BUDGET_RANGE[0]} and ${BUDGET_RANGE[1]}`);
  return n;
};

// Fields of a patch, all optional text: storage ("local" | https link),
// ticketing ("none" | https link), ticketingTool, titlePrefix, model, fetchBudget, postBudget, playBudget (dollars).
export const PATCH_FIELDS = ["storage", "ticketing", "ticketingTool", "titlePrefix", "model", "fetchBudget", "postBudget", "playBudget"];

// An Error that says which field of the patch is wrong, so a page can point at it.
export class SettingsError extends Error { constructor(message, field) { super(message); this.field = field; } }
const at = (field, fn) => { try { return fn(); } catch (e) { throw e instanceof SettingsError ? e : new SettingsError(String(e.message).replace(/; nothing was saved$/, ""), field); } };

// config + patch -> the new settings (a copy), or a SettingsError naming the field; nothing is written here.
export function applySettings(config, patch) {
  const unknown = Object.keys(patch).filter((k) => !PATCH_FIELDS.includes(k));
  if (unknown.length) throw new SettingsError(`unknown setting: ${unknown.join(", ")}`, unknown[0]);
  const c = structuredClone(config);
  // An empty answer means "not chosen": there is no default storage or ticket system, so it goes back to unset.
  if (patch.storage !== undefined) at("storage", () => { if (String(patch.storage).trim() === "") delete c.storage; else c.storage = storageFrom(patch.storage); });
  if (patch.ticketing !== undefined) at("ticketing", () => { if (String(patch.ticketing).trim() === "") delete c.ticketing; else c.ticketing = ticketingFrom(patch.ticketing); });
  // The agent reaches the ticket system with one tool (named, never a credential); evidence storage is the agent's own business.
  if (patch.ticketingTool !== undefined) {
    const text = String(patch.ticketingTool).trim();
    if (!text) { if (c.ticketing) delete c.ticketing.tool; }
    else at("ticketingTool", () => {
      if (!c.ticketing || c.ticketing.kind === "none") throw new Error("a tool needs a ticket system: choose the ticketing (a link) first");
      c.ticketing.tool = toolFrom(text);
    });
  }
  if (c.ticketing?.kind === "none") delete c.ticketing.tool;
  if (patch.titlePrefix !== undefined) at("titlePrefix", () => {
    if (!validTitlePrefix(patch.titlePrefix)) throw new Error("must be a short text (at most 40 characters)");
    c.titlePrefix = patch.titlePrefix;
  });
  if (patch.model !== undefined) at("model", () => {
    const m = String(patch.model).trim() || AGENT_DEFAULTS.model; // empty goes back to the default
    if (!validModel(m)) throw new Error("must be a name such as haiku, sonnet or a full model id");
    c.agent.model = m;
  });
  if (patch.fetchBudget !== undefined) at("fetchBudget", () => { c.agent.fetchBudgetUsd = budget("the budget", patch.fetchBudget); });
  if (patch.postBudget !== undefined) at("postBudget", () => { c.agent.postBudgetUsd = budget("the budget", patch.postBudget); });
  if (patch.playBudget !== undefined) at("playBudget", () => { c.agent.playBudgetUsd = budget("the budget", patch.playBudget); });
  return c;
}

// What the settings page and `runit settings` show: the values, what each falls back to, and what only `setup` changes.
export function settingsView(config) {
  const c = config ?? defaults();
  const choice = (v) => (v ? (v.kind === "local" ? "local" : v.kind === "none" ? "none" : v.url) : "");
  return {
    storage: choice(c.storage),
    ticketing: choice(c.ticketing), ticketingTool: c.ticketing?.tool ? `${c.ticketing.tool.kind}:${c.ticketing.tool.name}` : "",
    titlePrefix: c.titlePrefix,
    model: c.agent.model, fetchBudget: c.agent.fetchBudgetUsd, postBudget: c.agent.postBudgetUsd, playBudget: c.agent.playBudgetUsd,
    allowedHosts: c.allowedHosts,
    defaults: { model: AGENT_DEFAULTS.model, fetchBudget: AGENT_DEFAULTS.fetchBudgetUsd, postBudget: AGENT_DEFAULTS.postBudgetUsd, playBudget: AGENT_DEFAULTS.playBudgetUsd, titlePrefix: defaults().titlePrefix },
    range: BUDGET_RANGE,
  };
}

// Adds one test host to the allowed list (the runner confirmed it is a test environment), under the same lock. Returns whether it was new.
export async function allowHost(host, { configPath, waitMs } = {}) {
  if (!host || !validHostGlob(host)) throw new Error("that is not a host that can be allowed");
  return withLock("config", () => {
    const { config } = ensureLocal(configPath);
    if (config.allowedHosts.includes(host)) return false;
    writeConfig({ ...config, allowedHosts: [...config.allowedHosts, host] }, configPath);
    return true;
  }, { waitMs });
}

// Checks the whole patch, then writes once, under the same lock `setup` takes (two writers must not each write the other's answer away).
// The one writer `setup`, `settings` and the dashboard share: checks the whole patch against the saved settings (nothing is created or
// written for a wrong answer), makes this machine ready (ensureLocal), then writes once. A wrong value saved for storage or ticketing
// does not stop a new answer for it. `addHosts`: test hosts to allow as well (setup --add-host).
// Returns { config, made } (what ensureLocal created). Throws, writing nothing, when another command holds the lock longer than `waitMs` (default 30 s).
export async function changeSettings(patch, { configPath, waitMs, addHosts = [] } = {}) {
  return withLock("config", () => {
    const replacing = ["storage", "ticketing"].filter((k) => patch[k] !== undefined);
    const config = applySettings(settingsToChange(configPath, replacing), patch);
    const bad = addHosts.find((h) => !validHostGlob(h));
    if (bad !== undefined) throw new SettingsError(`${bad} is not a host that can be allowed`, "allowedHosts");
    for (const h of addHosts) if (!config.allowedHosts.includes(h)) config.allowedHosts.push(h);
    const { made } = ensureLocal(configPath, { replacing });
    if (Object.keys(patch).length || addHosts.length) writeConfig(config, configPath);
    return { config, made };
  }, { waitMs });
}
export const saveSettings = async (patch, opts) => (await changeSettings(patch, opts)).config;
