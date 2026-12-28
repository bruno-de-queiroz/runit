#!/usr/bin/env node
// PreToolUse guard (hooks/hooks.json): a test clip may only be recorded by the flow helper, which starts and stops the
// screencast inside one browser_run_code_unsafe call. A screencast started in one call and stopped in a later one
// records every pause while the model thinks, which is what made earlier clips mostly idle.
// Denies, with the fix in the reason:
//   - any Playwright video tool (browser_start_video and friends), in case a harness still offers them;
//   - inline browser_run_code_unsafe code that touches page.screencast for a test run;
//   - a flow file under ~/.runit that touches page.screencast but is not composed from scripts/flow-helpers.js.
// Anything else passes untouched. Never blocks on its own errors.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { expand } from "../../../lib/home.mjs";
import { isAbsolute, join, resolve, sep } from "node:path";
import { isMain } from "../../../lib/is-main.mjs";

// The flow helper carries this marker; the guard only lets a recording run through code that has it.
export const FLOW_MARKER = "runit:flow-helper v2";
const FLOW_MARKERS = /runit:flow-helper v2/;
// The plugin's own Playwright server (mcp__plugin_<plugin>_playwright__...) and its data folder.
const OWN_SERVER = /^mcp__plugin_runit_/;
const dataDirs = (home) => [join(home, ".runit")];
const under = (path, dir) => path === dir || path.startsWith(dir + sep);
const FIX =
  "Record only with the flow helper: compose it with scripts/compose-flow.mjs into ~/.runit/runs/<run-id>-<journey-slug>/flow.js, " +
  "rehearse it with SETTINGS.clip = null, then set SETTINGS.clip and run it again with browser_run_code_unsafe { filename }. " +
  "See references/execute.md, Recording.";

const VIDEO_TOOL = /__browser_(start_video|stop_video|video_chapter|video_show_actions|video_hide_actions)$/;
const RUN_CODE = /__browser_run_code_unsafe$/;
const SCREENCAST = /screencast\s*\.\s*(start|stop|showChapter|showOverlay|showActions)\b/;

// Returns a deny reason, or null to let the call through.
export function check(input, { home = homedir(), cwd = process.cwd(), read = (p) => readFileSync(p, "utf8") } = {}) {
  const tool = String(input?.tool_name ?? "");
  const args = input?.tool_input ?? {};
  if (VIDEO_TOOL.test(tool)) return `Video tools are not used for test clips: they keep recording while the model thinks. ${FIX}`;
  if (!RUN_CODE.test(tool)) return null;

  const uatServer = OWN_SERVER.test(tool);
  if (typeof args.code === "string" && !args.filename) {
    if (SCREENCAST.test(args.code) && (uatServer || /\.runit\b/.test(args.code)))
      return `Do not start or stop a screencast in inline code. ${FIX}`;
    return null;
  }
  if (typeof args.filename === "string") {
    const expanded = expand(args.filename, home);
    const path = isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
    if (!uatServer && !dataDirs(home).some((d) => under(path, d))) return null;
    let text;
    try {
      text = read(path);
    } catch {
      return null; // the tool itself reports a missing file
    }
    if (SCREENCAST.test(text) && !FLOW_MARKERS.test(text))
      return `This file records video but is not composed from the flow helper. ${FIX}`;
  }
  return null;
}

if (isMain(import.meta.url)) {
  let reason = null;
  try {
    reason = check(JSON.parse(readFileSync(0, "utf8")));
  } catch {
    reason = null;
  }
  if (reason) {
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }),
    );
  }
  process.exit(0);
}
