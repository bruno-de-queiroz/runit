// setup: makes this machine ready (folders, settings file, video recorder), records the runner's choices, then shows the doctor report.
// Safe to run again. It asks nothing itself: the agent asks (commands/setup.md) and passes the answers as flags. Nothing is stored
// that is not one of these choices, and never a credential.
import { failed, render, runChecks } from "../../doctor.mjs";
import { configFile } from "../../home.mjs";
import { validHostGlob } from "../../glob.mjs";
import { changeSettings, SettingsError } from "../../settings.mjs";
import { installFfmpeg, toHost } from "../../setup.mjs";
import { UsageError } from "../usage.mjs";

const FLAGS = { storage: "storage", ticketing: "ticketing", "ticketing-tool": "ticketingTool" };

export default {
  summary: "Prepare this machine and record where evidence is stored and where tickets live",
  usage: "[--storage local|<link>] [--ticketing none|<link>] [--ticketing-tool mcp:<name>|cli:<command>] [--add-host <url>]...",
  options: {
    storage: { type: "string", hint: "local|link", help: '"local", or the https link of the folder the evidence is published to' },
    ticketing: { type: "string", hint: "none|link", help: '"none", or the https address of the ticket system' },
    "ticketing-tool": { type: "string", hint: "mcp:<name>|cli:<command>", help: "the tool the agent uses to reach the ticket system (its name only)" },
    "add-host": { type: "string", multiple: true, hint: "url", help: "a test environment that may be run against (never production)" },
    "skip-install": { type: "boolean", help: "do not install the video recorder" },
  },
  async run(values, positionals, out) {
    if (positionals.length) throw new UsageError("setup takes no arguments, only options");
    // An empty answer is not one (the settings command clears a choice; setup only records them).
    const empty = Object.keys(FLAGS).find((f) => values[f] !== undefined && !String(values[f]).trim());
    if (empty) throw new UsageError(`--${empty} needs a value`);
    const patch = Object.fromEntries(Object.entries(FLAGS).filter(([f]) => values[f] !== undefined).map(([f, k]) => [k, values[f]]));
    const hosts = (values["add-host"] ?? []).map((h) => [h, toHost(h)]);
    const bad = hosts.find(([, host]) => !host || !validHostGlob(host));
    if (bad) throw new UsageError(`not a valid host or URL: ${bad[0]} (a "*" must stay inside one label and the last two labels must be literal, so "*.example.com" is fine and "*.com" is not)`);

    // The settings writer checks every answer before anything is written, under the lock two setups (or the dashboard) share.
    let config, made;
    try { ({ config, made } = await changeSettings(patch, { addHosts: hosts.map(([, host]) => host) })); } catch (e) { throw e instanceof SettingsError ? new UsageError(e.message) : e; }
    for (const f of made) out.log(`created ${f}`);
    out.log(`settings: ${configFile()}`);
    out.log(`storage: ${config.storage ? (config.storage.kind === "local" ? "only on this machine" : config.storage.url) : "(not chosen)"}`);
    out.log(`ticketing: ${config.ticketing ? (config.ticketing.kind === "none" ? "none" : config.ticketing.url) : "(not chosen)"}`);
    if (config.ticketing?.tool) out.log(`ticketing tool: ${config.ticketing.tool.kind}:${config.ticketing.tool.name}`);
    out.log(`allowed hosts: ${config.allowedHosts.join(", ") || "(none)"}`);
    if (!values["skip-install"]) {
      try { if (await installFfmpeg()) out.log("installed the video recorder (ffmpeg)"); } catch (e) { out.error(`could not install the video recorder: ${String(e.message).split("\n")[0]}`); }
    }
    const results = await runChecks();
    out.log(`\n${render(results)}`);
    return failed(results) ? 1 : 0;
  },
};
