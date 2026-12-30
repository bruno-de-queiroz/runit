// The runner's settings (config.json under the data folder): one reader, one writer, one place that knows the shapes.
// storage: where evidence goes ("local", or "remote" with the link the agent publishes to); ticketing: where tickets live
// ("none", or "remote" with the address of the ticket system). runit never opens either: the agent does, with its own tools.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { writeAtomic } from "./atomic.mjs";
import { configFile, defaultState, expand } from "./home.mjs";
import { httpsUrl } from "./url.mjs";

export const STORAGE_KINDS = ["local", "remote"];
export const TICKETING_KINDS = ["none", "remote"];

export const TOOL_KINDS = ["mcp", "cli"];
export const TOOL_NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,59}$/; // an MCP server's name (plugin servers have colons) or a program's

// The background agent the dashboard may start (lib/agent/): which model, and the most one run may spend (a cap, not a price).
export const AGENT_DEFAULTS = { model: "haiku", fetchBudgetUsd: 1, postBudgetUsd: 0.1, playBudgetUsd: 5 };
export const BUDGET_RANGE = [0.01, 50];
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:\[\]-]{0,59}$/; // an alias ("haiku") or a full model id; never starts with "-"

// Each field's rule, in one place: the settings file (normalize), the settings page and `settings` (lib/settings.mjs), `setup` and the agent adapter.
export const validTool = (t) => !!t && TOOL_KINDS.includes(t.kind) && TOOL_NAME.test(t.name ?? "");
export const validModel = (m) => typeof m === "string" && MODEL_NAME.test(m);
export const validBudget = (n) => Number.isFinite(n) && n >= BUDGET_RANGE[0] && n <= BUDGET_RANGE[1];
export const validTitlePrefix = (v) => typeof v === "string" && v.length <= 40 && !/\p{Cc}/u.test(v);

export const defaults = () => ({
  allowedHosts: [],
  titlePrefix: "[DRAFT] ",
  agent: { ...AGENT_DEFAULTS },
  storageState: defaultState(),
});

// Raw JSON -> the settings. There is no default storage or ticketing platform: both stay undefined until `setup` records
// the runner's choice. Throws a plain message for a kind we do not know.
export function normalize(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("the settings file must hold one JSON object");
  const c = { ...defaults(), ...raw };
  c.storageState ||= defaultState();
  for (const [name, kinds] of [["storage", STORAGE_KINDS], ["ticketing", TICKETING_KINDS]]) {
    const v = c[name];
    if (!v) continue;
    if (!kinds.includes(v.kind)) throw new Error(`${name}.kind must be one of ${kinds.join(", ")}`);
    if (v.kind === "remote" && !httpsUrl(v.url)) throw new Error(`${name}.url must be an https link when ${name}.kind is "remote"`);
  }
  // The tool the agent reaches the ticket system with, by name only (a dashboard-started post needs it; a live session finds its own).
  if (c.ticketing?.tool !== undefined && !validTool(c.ticketing.tool)) throw new Error('ticketing.tool must be { kind: "mcp" | "cli", name }');
  if (!Array.isArray(c.allowedHosts)) throw new Error("allowedHosts must be a list");
  if (!validTitlePrefix(c.titlePrefix)) throw new Error("titlePrefix must be a short text (at most 40 characters)");
  if (raw.agent !== undefined && (!raw.agent || typeof raw.agent !== "object" || Array.isArray(raw.agent))) throw new Error("agent must be an object");
  c.agent = { ...AGENT_DEFAULTS, ...raw.agent };
  if (!validModel(c.agent.model)) throw new Error("agent.model must be a model name such as haiku, sonnet or a full model id");
  for (const k of ["fetchBudgetUsd", "postBudgetUsd", "playBudgetUsd"]) if (!validBudget(c.agent[k])) throw new Error(`agent.${k} must be a number of dollars between ${BUDGET_RANGE[0]} and ${BUDGET_RANGE[1]}`);
  return c;
}

// The saved-login file the settings name, as an absolute path (the default one when there are no settings).
export const savedLoginFile = (config) => expand(config?.storageState ?? defaultState());
// Playwright fails its first browser call on a missing saved-login file, so an empty one is created; one already there (a real login)
// is never replaced. True when it was created.
export function ensureSavedLogin(file) {
  if (existsSync(file)) return false;
  mkdirSync(dirname(file), { recursive: true });
  try { writeFileSync(file, JSON.stringify({ cookies: [], origins: [] }) + "\n", { flag: "wx" }); return true; } catch (e) { if (e.code === "EEXIST") return false; throw e; }
}

const unusable = (path, e) => new Error(`${path} cannot be used (${e.message}). Fix or delete that file, then run /runit:setup.`);

// null when the file does not exist; throws, naming the file, when it is not valid.
export function readConfig(file = configFile()) {
  const path = expand(file);
  if (!existsSync(path)) return null;
  try { return normalize(JSON.parse(readFileSync(path, "utf8"))); } catch (e) { throw unusable(path, e); }
}

// The file's own JSON object without checking its kinds, so `setup` can replace the answer that is wrong.
// Throws when the file is not JSON or not an object.
export function readRawConfig(file = configFile()) {
  const path = expand(file);
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("the settings file must hold one JSON object");
    return raw;
  } catch (e) { throw unusable(path, e); }
}

export function writeConfig(config, file = configFile()) {
  return writeAtomic(expand(file), JSON.stringify(normalize(config), null, 2) + "\n");
}

