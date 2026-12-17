// setup: makes this machine ready (folders, settings file, video recorder), records the runner's choices, then shows the doctor report.
// Safe to run again. It asks nothing itself: the agent asks (commands/setup.md) and passes the answers as flags. Nothing is stored
// that is not one of these choices, and never a credential.
import { failed, render, runChecks } from "../../doctor.mjs";
import { configFile } from "../../home.mjs";
import { validHostGlob } from "../../glob.mjs";
import { writeConfig } from "../../config.mjs";
import { acquire } from "../../lock.mjs";
import { ensureLocal, installFfmpeg, storageFrom, ticketingFrom, toHost, toolFrom } from "../../setup.mjs";
import { UsageError } from "../usage.mjs";

export default {
  summary: "Prepare this machine and record where evidence is stored and where tickets live",
  usage: "[--storage local|<link>] [--ticketing none|<link>] [--storage-tool mcp:<name>|cli:<command>] [--ticketing-tool mcp:<name>|cli:<command>] [--add-host <url>]...",
  options: {
    storage: { type: "string", hint: "local|link", help: '"local", or the https link of the folder the evidence is published to' },
    ticketing: { type: "string", hint: "none|link", help: '"none", or the https address of the ticket system' },
    "storage-tool": { type: "string", hint: "mcp:<name>|cli:<command>", help: "the tool the agent uses to read and write the storage (its name only)" },
    "ticketing-tool": { type: "string", hint: "mcp:<name>|cli:<command>", help: "the tool the agent uses to reach the ticket system (its name only)" },
    "add-host": { type: "string", multiple: true, hint: "url", help: "a test environment that may be run against (never production)" },
    "skip-install": { type: "boolean", help: "do not install the video recorder" },
  },
  async run(values, positionals, out) {
    if (positionals.length) throw new UsageError("setup takes no arguments, only options");
    // Check every answer before anything is written.
    let storage, ticketing, storageTool, ticketingTool;
    try {
      if (values.storage !== undefined) storage = storageFrom(values.storage);
      if (values.ticketing !== undefined) ticketing = ticketingFrom(values.ticketing);
      if (values["storage-tool"] !== undefined) storageTool = toolFrom(values["storage-tool"]);
      if (values["ticketing-tool"] !== undefined) ticketingTool = toolFrom(values["ticketing-tool"]);
    } catch (e) { throw new UsageError(e.message); }
    const hosts = (values["add-host"] ?? []).map((h) => [h, toHost(h)]);
    const bad = hosts.find(([, host]) => !host || !validHostGlob(host));
    if (bad) throw new UsageError(`not a valid host or URL: ${bad[0]} (a "*" must stay inside one label and the last two labels must be literal, so "*.example.com" is fine and "*.com" is not)`);

    const release = await acquire("config"); // two setups at once would each write the other's answer away
    if (!release) throw new Error("another runit command is changing the settings; try again in a moment");
    let config, made;
    try {
      ({ config, made } = ensureLocal(undefined, { replacing: [storage && "storage", ticketing && "ticketing"].filter(Boolean) }));
      for (const f of made) out.log(`created ${f}`);
      if (storage) config.storage = storage;
      if (ticketing) config.ticketing = ticketing;
      // A tool belongs to a remote: with local storage or no ticket system there is nothing to reach.
      for (const [name, tool] of [["storage", storageTool], ["ticketing", ticketingTool]]) {
        if (!tool) continue;
        if (!config[name] || config[name].kind === "local" || config[name].kind === "none") throw new UsageError(`--${name}-tool needs a remote ${name}: choose one with --${name} first`);
        config[name].tool = tool;
      }
      if (storage?.kind === "local" && config.storage) delete config.storage.tool;
      for (const [, host] of hosts) if (!config.allowedHosts.includes(host)) config.allowedHosts.push(host);
      if (storage || ticketing || storageTool || ticketingTool || hosts.length) writeConfig(config);
    } finally { release(); }
    out.log(`settings: ${configFile()}`);
    out.log(`storage: ${config.storage ? (config.storage.kind === "local" ? "only on this machine" : config.storage.url) : "(not chosen)"}`);
    out.log(`ticketing: ${config.ticketing ? (config.ticketing.kind === "none" ? "none" : config.ticketing.url) : "(not chosen)"}`);
    for (const name of ["storage", "ticketing"]) if (config[name]?.tool) out.log(`${name} tool: ${config[name].tool.kind}:${config[name].tool.name}`);
    out.log(`allowed hosts: ${config.allowedHosts.join(", ") || "(none)"}`);
    if (!values["skip-install"]) {
      try { if (await installFfmpeg()) out.log("installed the video recorder (ffmpeg)"); } catch (e) { out.error(`could not install the video recorder: ${String(e.message).split("\n")[0]}`); }
    }
    const results = await runChecks();
    out.log(`\n${render(results)}`);
    return failed(results) ? 1 : 0;
  },
};
