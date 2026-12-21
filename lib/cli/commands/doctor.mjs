// doctor [--env <url>] [--dry-run] [--fix]: what is ready on this machine and what is not, with a fix for each problem.
import { failed, render, runChecks } from "../../doctor.mjs";
import { ensureLocal, installFfmpeg } from "../../setup.mjs";
import { UsageError } from "../usage.mjs";

export default {
  summary: "Check this machine and the settings, and say how to fix what is wrong",
  usage: "[--env <url>] [--dry-run] [--fix]",
  options: {
    env: { type: "string", hint: "url", help: "the environment about to be tested (also checks it is on the allowed list)" },
    "dry-run": { type: "boolean", help: "a dry run needs no browser, login or storage: check only what it needs" },
    fix: { type: "boolean", help: "first do the safe local fixes: create folders and the settings file, install the video recorder" },
  },
  async run(values, positionals, out) {
    if (positionals.length) throw new UsageError("doctor takes no arguments");
    if (values.fix) {
      try { for (const f of ensureLocal().made) out.log(`created ${f}`); } catch (e) { out.error(e.message); }
      try { if (await installFfmpeg()) out.log("installed the video recorder (ffmpeg)"); } catch (e) { out.error(`could not install the video recorder: ${String(e.message).split("\n")[0]}`); }
    }
    const results = await runChecks({ env: values.env, dryRun: values["dry-run"] });
    out.log(render(results));
    return failed(results) ? 1 : 0;
  },
};
