// settings: shows the runner's settings, and changes the ones given as options. The dashboard's settings page edits the same file
// through lib/settings.mjs. Never a credential: only choices (where things go, which tool reaches them, which model, how much it may spend).
import { readConfig } from "../../config.mjs";
import { configFile } from "../../home.mjs";
import { applySettings, saveSettings, settingsView } from "../../settings.mjs";
import { UsageError } from "../usage.mjs";

const FLAGS = { storage: "storage", "storage-tool": "storageTool", ticketing: "ticketing", "ticketing-tool": "ticketingTool", "title-prefix": "titlePrefix", model: "model", "fetch-budget": "fetchBudget", "post-budget": "postBudget", "play-budget": "playBudget" };

export default {
  summary: "Show or change the settings: storage, tickets, the background agent's model and budgets",
  usage: "[--storage local|<link>] [--storage-tool mcp:<name>|cli:<command>|''] [--ticketing none|<link>] [--ticketing-tool ...] [--model <name>] [--fetch-budget <usd>] [--post-budget <usd>] [--play-budget <usd>] [--title-prefix <text>]",
  options: {
    storage: { type: "string", hint: "local|link", help: '"local", or the https link of the folder evidence is published to' },
    "storage-tool": { type: "string", hint: "mcp:<name>|cli:<command>", help: "the tool the agent publishes with (its name only); an empty value clears it" },
    ticketing: { type: "string", hint: "none|link", help: '"none", or the https address of the ticket system' },
    "ticketing-tool": { type: "string", hint: "mcp:<name>|cli:<command>", help: "the tool the agent reaches the ticket system with (its name only); an empty value clears it" },
    model: { type: "string", hint: "name", help: "the model the dashboard's background agent uses (haiku, sonnet, or a full model id); empty goes back to haiku" },
    "fetch-budget": { type: "string", hint: "usd", help: "the most one import or restore run may spend, in dollars (a cap, not a price)" },
    "post-budget": { type: "string", hint: "usd", help: "the most one posted summary may spend, in dollars" },
    "play-budget": { type: "string", hint: "usd", help: "the most one dry run started from the dashboard may spend, in dollars" },
    "title-prefix": { type: "string", hint: "text", help: "put before every report title" },
  },
  async run(values, positionals, out) {
    if (positionals.length) throw new UsageError("settings takes no arguments, only options");
    const patch = Object.fromEntries(Object.entries(FLAGS).filter(([f]) => values[f] !== undefined).map(([f, k]) => [k, values[f]]));
    const config = readConfig();
    if (Object.keys(patch).length) {
      try { applySettings(config ?? (await import("../../config.mjs")).defaults(), patch); } catch (e) { throw new UsageError(e.message); } // check everything first
      await saveSettings(patch);
      out.log(`saved to ${configFile()}`);
    }
    const v = settingsView(Object.keys(patch).length ? readConfig() : config);
    const row = (name, value, note = "") => out.log(`${name.padEnd(16)} ${String(value === "" ? "(not set)" : value).padEnd(44)} ${note}`.trimEnd());
    row("storage", v.storage, v.storage === "" ? "run: settings --storage local|<link>" : ""); row("storage tool", v.storageTool);
    row("ticketing", v.ticketing, v.ticketing === "" ? "run: settings --ticketing none|<link>" : ""); row("ticketing tool", v.ticketingTool);
    row("model", v.model, `default ${v.defaults.model}`);
    row("import budget", `$${v.fetchBudget}`, `default $${v.defaults.fetchBudget}, a cap per run`); row("post budget", `$${v.postBudget}`, `default $${v.defaults.postBudget}`);
    row("play budget", `$${v.playBudget}`, `default $${v.defaults.playBudget}`);
    row("title prefix", v.titlePrefix);
    row("allowed hosts", v.allowedHosts.join(", ") || "", "changed with: setup --add-host");
    return 0;
  },
};
