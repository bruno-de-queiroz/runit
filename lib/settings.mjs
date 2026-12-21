// The runner's settings in one place: what `runit settings` and the dashboard's settings page read and change. Everything here is a
// choice (never a credential). The values come as text, the same forms the setup flags take, so the terminal and the page share one parser.
import { writeConfig, defaults, BUDGET_RANGE, AGENT_DEFAULTS, LOCALE, MODEL_NAME } from "./config.mjs";
import { acquire } from "./lock.mjs";
import { ensureLocal, storageFrom, ticketingFrom, toolFrom } from "./setup.mjs";

const budget = (name, v) => {
  const n = typeof v === "number" ? v : /^\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : NaN;
  if (!(n >= BUDGET_RANGE[0] && n <= BUDGET_RANGE[1])) throw new Error(`${name} must be a number of dollars between ${BUDGET_RANGE[0]} and ${BUDGET_RANGE[1]}`);
  return n;
};

// Fields of a patch, all optional text: storage ("local" | https link), storageTool ("mcp:<name>" | "cli:<command>" | "" to clear),
// ticketing ("none" | https link), ticketingTool, titlePrefix, locale, model, fetchBudget, postBudget (dollars).
export const PATCH_FIELDS = ["storage", "storageTool", "ticketing", "ticketingTool", "titlePrefix", "locale", "model", "fetchBudget", "postBudget"];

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
  for (const [name, field] of [["storage", "storageTool"], ["ticketing", "ticketingTool"]]) {
    if (patch[field] === undefined) continue;
    const text = String(patch[field]).trim();
    if (!text) { if (c[name]) delete c[name].tool; continue; }
    at(field, () => {
      if (!c[name] || c[name].kind === "local" || c[name].kind === "none") throw new Error(`a tool belongs to a remote ${name}: set the ${name} to a link first`);
      c[name].tool = toolFrom(text);
    });
  }
  for (const name of ["storage", "ticketing"]) if (c[name] && (c[name].kind === "local" || c[name].kind === "none")) delete c[name].tool;
  if (patch.titlePrefix !== undefined) at("titlePrefix", () => {
    if (typeof patch.titlePrefix !== "string" || patch.titlePrefix.length > 40 || /\p{Cc}/u.test(patch.titlePrefix)) throw new Error("must be a short text (at most 40 characters)");
    c.titlePrefix = patch.titlePrefix;
  });
  if (patch.locale !== undefined) at("locale", () => { if (!LOCALE.test(String(patch.locale).trim())) throw new Error("must look like en or pt-BR"); c.defaultLocale = String(patch.locale).trim(); });
  if (patch.model !== undefined) at("model", () => {
    const m = String(patch.model).trim() || AGENT_DEFAULTS.model; // empty goes back to the default
    if (!MODEL_NAME.test(m)) throw new Error("must be a name such as haiku, sonnet or a full model id");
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
    storage: choice(c.storage), storageTool: c.storage?.tool ? `${c.storage.tool.kind}:${c.storage.tool.name}` : "",
    ticketing: choice(c.ticketing), ticketingTool: c.ticketing?.tool ? `${c.ticketing.tool.kind}:${c.ticketing.tool.name}` : "",
    titlePrefix: c.titlePrefix, locale: c.defaultLocale,
    model: c.agent.model, fetchBudget: c.agent.fetchBudgetUsd, postBudget: c.agent.postBudgetUsd, playBudget: c.agent.playBudgetUsd,
    allowedHosts: c.allowedHosts,
    defaults: { model: AGENT_DEFAULTS.model, fetchBudget: AGENT_DEFAULTS.fetchBudgetUsd, postBudget: AGENT_DEFAULTS.postBudgetUsd, playBudget: AGENT_DEFAULTS.playBudgetUsd, titlePrefix: defaults().titlePrefix, locale: defaults().defaultLocale },
    range: BUDGET_RANGE,
  };
}

// Checks the whole patch, then writes once, under the same lock `setup` takes (two writers must not each write the other's answer away).
export async function saveSettings(patch, { configPath } = {}) {
  const release = await acquire("config");
  try {
    const { config } = ensureLocal(configPath);
    const next = applySettings(config, patch);
    if (Object.keys(patch).length) writeConfig(next, configPath);
    return next;
  } finally { release(); }
}
