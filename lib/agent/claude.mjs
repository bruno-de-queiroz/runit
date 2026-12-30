// The Claude Code adapter for executeWithAgent (lib/agent/index.mjs): how to start `claude -p`, and how to read its
// stream-json output as the neutral events the runner understands. Another agent (Codex, ...) is another file with
// the same four members: name, binary, command(), parse().
//
// Flags that matter, verified against claude 2.1.x:
//  --model haiku                      a small model: the schema, the fixed prompts and the server-side checks carry the safety
//  --disable-slash-commands, --settings {"disableAllHooks":true}   no plugin hooks or skills in a background run
//  --strict-mcp-config + empty config  for a command-line tool: no MCP server is loaded at all (a default run loads them all: slow, costly)
//  --permission-mode acceptEdits       the agent may write in its working folder (the staging folder); other writes are refused
//  --allowedTools                      the only tools that run without asking; anything else is denied, as nobody can answer a prompt
// The prompt goes in on stdin: the tool flags take lists and would swallow a prompt given as an argument.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { SESSION_ID } from "./output.mjs";
import { TOOL_NAME, validModel } from "../config.mjs";
const norm = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, "_");

// The command-line programs the user's own Claude settings already allow (Bash(prog *) rules): the model cannot see its permission
// list, and without it guesses at programs that are not there.
function allowedPrograms() {
  try {
    const f = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json");
    const allow = JSON.parse(readFileSync(f, "utf8"))?.permissions?.allow;
    const names = (Array.isArray(allow) ? allow : []).map((r) => /^Bash\(([A-Za-z0-9][\w.-]{0,59})(?: \*|:\*)?\)$/.exec(String(r))?.[1]).filter(Boolean);
    return [...new Set(names)].slice(0, 30);
  } catch { return []; }
}
// The prompt, with those programs named after it (none: the prompt as it is).
const withPrograms = (prompt, programs) => (programs.length ? `${prompt}\n\nThe command-line programs you are allowed to run (try these first, \`<program> --help\` shows how to use one): ${programs.join(", ")}.` : prompt);

// A play run is the opposite of the fetch and post tasks: the runit plugin loads (the play skill and its visible Playwright browser), the
// user's own settings load (their ticket tool lives there), hooks stay off, and the session is kept so the next turn can resume it
// (--resume) with the runner's answers. What may run without asking is the runit scripts, the browser, whatever the user's own settings allow
// (setup puts the ticket tools there), and file work inside the working folder (the runit data folder); anything else is denied, as nobody can answer a prompt.
const PLAY_TOOLS = ["Bash", "Read", "Write", "Edit", "Glob", "Grep", "Skill"];
const PLUGIN_ROOT = /^[\w./ @~+-]{1,300}$/;
function playCommand({ prompt, schema, budgetUsd, model, play }) {
  if (!PLUGIN_ROOT.test(play.root ?? "")) throw new Error("the runit folder has characters that are not allowed");
  if (play.session !== undefined && !SESSION_ID.test(play.session)) throw new Error("the session id is not valid");
  // How the ticket is read is the model's call, with what the user's own Claude settings allow in a headless run (/runit:setup puts the tools there:
  // runit names none and allows none itself, beyond its own scripts and browser). The programs those settings allow are named to the model. Their own
  // Playwright is taken away: the plugin's is the one the skill uses. If nothing can reach the ticket the model asks the runner (the prompt says so).
  const allowed = [`Bash(node ${play.root}/*)`, `Bash(node "${play.root}/*)`, "mcp__plugin_runit_playwright__*", "Skill", "Read", "Glob", "Grep"];
  const args = ["-p", "--model", model, "--output-format", "stream-json", "--verbose", "--plugin-dir", play.root, "--setting-sources", "user",
    "--settings", JSON.stringify({ disableAllHooks: true }), "--max-budget-usd", String(budgetUsd), "--json-schema", JSON.stringify(schema),
    "--permission-mode", "acceptEdits", `--tools=${PLAY_TOOLS.join(",")}`, "--allowedTools", ...allowed, "--disallowedTools", "mcp__playwright__*"];
  if (play.session) args.push("--resume", play.session);
  return { args, stdin: withPrograms(prompt, allowedPrograms()) };
}

export default {
  name: "claude",
  binary: "claude",
  // tool: { kind: "mcp" | "cli", name }, { kind: "any" } (whichever tool the user's own settings already allow) or null; writes: whether the agent may save files in its working folder.
  command({ prompt, schema, tool, budgetUsd, writes, model = "haiku", play }) {
    if (!validModel(model)) throw new Error("the model name has characters that are not allowed");
    if (play) return playCommand({ prompt, schema, tool, budgetUsd, model, play });
    const args = ["-p", "--model", model, "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--disable-slash-commands",
      "--setting-sources", "", "--settings", JSON.stringify({ disableAllHooks: true }), "--max-budget-usd", String(budgetUsd), "--json-schema", JSON.stringify(schema)];
    // mcp names are what config accepts (plugin servers have colons); a command name must be a plain program name (it goes into a Bash() rule)
    if (tool && tool.kind !== "any" && !(tool.kind === "mcp" ? TOOL_NAME : /^[A-Za-z0-9][\w.-]{0,59}$/).test(tool.name ?? "")) throw new Error("the tool name has characters that are not allowed");
    const builtin = [];
    const allowed = [];
    // "any": the user's own settings load (their permission rules decide what may run, everything else is denied in a headless run), so the
    // agent can read a link with the command-line programs the user already allows. Every MCP server the user has loads and its tools are allowed (user decision: nobody can answer a permission prompt in a background run). Hooks stay off; the folder is an empty staging one.
    // A headless run cannot use a browser to download files, and the Playwright server is loaded for every session by the runit
    // plugin: take it, and a user-level one of the same name, away from the run (a denied tool is not offered to the model).
    if (tool?.kind === "any") { builtin.push("Bash"); args[args.indexOf("--setting-sources") + 1] = "user"; args.push("--disallowedTools", "mcp__plugin_runit_playwright__*", "mcp__playwright__*"); allowed.push("mcp__*"); }
    if (tool?.kind === "cli") { builtin.push("Bash"); allowed.push(`Bash(${tool.name} *)`, `Bash(${tool.name})`); }
    if (tool?.kind === "mcp") allowed.push(`mcp__${norm(tool.name)}__*`);
    if (writes) builtin.push("Write");
    args.push(`--tools=${builtin.join(",")}`);
    if (allowed.length) args.push("--allowedTools", ...allowed);
    if (writes) args.push("--permission-mode", "acceptEdits");
    if (tool?.kind === "cli" || !tool) args.push("--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}');
    return { args, stdin: withPrograms(prompt, tool?.kind === "any" ? allowedPrograms() : []) };
  },
  // One output line -> { type: "init", needsLogin: [name] } | { type: "progress", text } | { type: "result", output, error?, costUsd? } | null
  parse(line) {
    let e;
    try { e = JSON.parse(line); } catch { return null; }
    if (e?.type === "system" && e.subtype === "init") return { type: "init", ...(typeof e.session_id === "string" ? { session: e.session_id } : {}), needsLogin: (e.mcp_servers ?? []).filter((m) => m.status === "needs-auth").map((m) => norm(m.name)) };
    if (e?.type === "assistant") {
      const uses = (e.message?.content ?? []).filter((c) => c?.type === "tool_use");
      return uses.length ? { type: "progress", text: `Using ${String(uses[0].name).replace(/^mcp__/, "").replace(/__/g, " ")}` } : null;
    }
    if (e?.type === "result") return { type: "result", output: e.structured_output ?? null, error: e.is_error ? String(e.subtype ?? "error") : undefined, detail: e.is_error && typeof e.result === "string" ? e.result : undefined, costUsd: e.total_cost_usd };
    return null;
  },
  // What a stop reason means to the person reading it (the raw code is a Claude Code one).
  explain(reason, { budgetUsd } = {}, detail) {
    if (reason === "error_max_budget_usd") return `it used up its $${Number(budgetUsd).toFixed(2)} budget before it finished`;
    if (reason === "error_max_turns") return "it used up its allowed steps before it finished";
    if (reason === "error_during_execution") return "it hit an error while running";
    // "success" with an error flag: the last thing the model said was itself an error, and that text is the reason.
    if (reason === "success") return detail ? `it ended with an error: ${detail.trim().split("\n")[0].slice(0, 300)}` : "it ended with an error and gave no reason";
    return reason;
  },
  loginHow: () => "Log in from a normal Claude Code session (run /mcp there), then try again here.",
  needsLoginFor: (tool, names) => tool?.kind === "mcp" && names.includes(norm(tool.name)),
};
