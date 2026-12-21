// dashboard [--port]: starts the dashboard server in the background (if this version is not already answering) and opens it.
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { dashboardFile } from "../../home.mjs";
import { detach, run } from "../../exec.mjs";
import { openCommand } from "../../platform.mjs";
import { NAME } from "../../publish.mjs";
import { pluginVersion } from "../../version.mjs";
import { UsageError } from "../usage.mjs";

const SERVER = fileURLToPath(new URL("../../../panel/server.ts", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "none": nothing answers; "other": something else answers; otherwise { version, pid } of a runit dashboard.
async function probe(port) {
  let res;
  try { res = await fetch(`http://127.0.0.1:${port}/api/active`, { signal: AbortSignal.timeout(1500) }); } catch { return "none"; }
  const body = await res.json().catch(() => null);
  return body?.runit && Number.isInteger(body.runit.pid) && body.runit.pid > 1 && body.runit.pid !== process.pid ? body.runit : "other";
}
// True only for a server this machine's runit started: its own record names this pid and port, and the pid is running panel/server.ts.
async function isOurs(seen, port) {
  try {
    const rec = JSON.parse(readFileSync(dashboardFile(), "utf8"));
    if (rec.pid !== seen.pid || rec.port !== port) return false;
    return (await run("ps", ["-p", String(seen.pid), "-o", "command="], { timeoutMs: 5000 })).stdout.includes("panel/server.ts");
  } catch { return false; }
}
async function until(port, want, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (want(await probe(port))) return true;
  return false;
}

export default {
  summary: "Start the dashboard and open it in the browser (at a ticket, with a key)",
  usage: "[<KEY>] [--port <port>] [--no-open]",
  options: {
    port: { type: "string", hint: "port", help: "port to serve on (default 4173)" },
    "no-open": { type: "boolean", help: "start it but do not open the browser" },
  },
  async run(values, positionals, out) {
    const [key, ...extra] = positionals;
    if (extra.length || (key && !NAME.test(key))) throw new UsageError("give at most one ticket key, for example SC-1234");
    const port = Number(values.port ?? 4173);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new UsageError("--port must be a number from 1 to 65535");
    let seen = await probe(port);
    if (seen === "other") { out.error(`Port ${port} is used by something that is not this runit dashboard (an older one?). Pick another with --port.`); return 1; }
    // A dashboard left running by an older copy of the plugin serves old code: replace it (only runit's own, found by its own answer).
    if (seen !== "none" && seen.version !== pluginVersion()) {
      if (!await isOurs(seen, port)) { out.error(`Port ${port} has a runit dashboard of another version that this command did not start. Stop it, or pick another port with --port.`); return 1; }
      try { process.kill(seen.pid, "SIGTERM"); } catch { /* already gone */ }
      if (!await until(port, (s) => s === "none", 4000)) { out.error(`The dashboard on port ${port} is an older version and did not stop. Stop it, or pick another port with --port.`); return 1; }
      seen = "none";
    }
    if (seen === "none") {
      detach(process.execPath, [SERVER, "--port", String(port)]);
      if (!await until(port, (s) => s !== "none")) { out.error(`The dashboard did not start on port ${port}.`); return 1; }
    }
    const url = `http://127.0.0.1:${port}${key ? `/${key}` : ""}`;
    out.log(`runit dashboard: ${url}`);
    if (!values["no-open"]) { const o = openCommand(url); detach(o.cmd, o.args); }
    return 0;
  },
};
