// `import`: brings a ticket's runs from a folder on this machine into the local store (~/.runit/tickets/<KEY>/), and records where
// they came from in each run's marker (publish.mjs). runit never downloads: when the source is a link, the agent fetches it into
// an empty folder (stageDir) first, with its own tools, and the same call then imports that folder. Restoring clips that were
// deleted locally is the same thing: fetch again, import again; files already here, and markers naming another remote, are left alone.
//
// The folder holds the remote folder's files, flat: <run-id>-run.json (required), and optionally the clips and screenshots
// (<run-id>.webm, <run-id>-<name>.png), and the session's <base-run-id>-session-usage.json. An optional remote.json says where it came from and what the remote holds:
//   { "provider": "...", "url": "https://...", "id": "...", "files": { "<file name>": { "id": "...", "url": "https://..." } } }
import { validateRun } from "../skills/play/scripts/validate-run.mjs";
import { copyFileSync, constants, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { mirrorDir, stageRoot } from "./home.mjs";
import { NAME, readPublish, recordPublish } from "./publish.mjs";
import { httpsUrl, ref } from "./url.mjs";

const RUN = "-run.json", MEDIA = /\.(webm|png)$/;
const belongs = (name, runId) => (name.startsWith(`${runId}-`) || name.startsWith(`${runId}.`)) && MEDIA.test(name) && NAME.test(name);

// <base-run-id>-session-usage.json: what the whole session spent (skills/play/scripts/effort.mjs). It belongs to every run whose id
// is that base id or starts with it and a dash (the runs of the journeys of one session), so it is copied once, with the first of them.
const USAGE = "-session-usage.json";
const usageBase = (name) => (name.endsWith(USAGE) && name.length > USAGE.length ? name.slice(0, -USAGE.length) : null);

const MAX_MANIFEST = 2 * 1024 * 1024, MAX_RUN = 8 * 1024 * 1024, MAX_FILES = 5000, STALE_DAYS = 7;
const MAX_FOLDER_FILES = 2000, MAX_FOLDER_BYTES = Number(process.env.RUNIT_TEST_MAX_BYTES) || 4 * 1024 ** 3; // what one folder may hold before anything is copied

// A new empty folder for the agent to fetch a remote copy into. Folders handed out and never imported are pruned after a week.
export function stageDir() {
  const root = stageRoot();
  mkdirSync(root, { recursive: true });
  for (const n of readdirSync(root)) {
    const p = join(root, n), st = lstatSync(p);
    if (/^in-/.test(n) && st.isDirectory() && Date.now() - st.mtimeMs > STALE_DAYS * 864e5) rmSync(p, { recursive: true, force: true });
  }
  return mkdtempSync(join(root, "in-"));
}

// Removes a folder runit handed out, once its contents are imported. Never anything else: the path must itself be a real folder
// (not a link) directly inside the handing-out folder, so a link the agent made cannot lead the delete elsewhere.
export function discardStage(src) {
  try {
    if (!lstatSync(src).isDirectory()) return false;
    const real = realpathSync(src), root = realpathSync(stageRoot());
    if (dirname(real) !== root || !/^in-/.test(basename(real))) return false;
    rmSync(real, { recursive: true, force: true });
    return true;
  } catch { return false; }
}

// A JSON file from the folder, refused when it is too big to be a run file or a remote.json.
function readJson(path, name, max) {
  if (statSync(path).size > max) throw new Error(`${name} is too big (more than ${Math.round(max / 1048576)} MB)`);
  try { return JSON.parse(readFileSync(path, "utf8")); } catch { throw new Error(`${name} is not valid JSON`); }
}

const sameRemote = (a, b) => !!((a.url && b?.url && a.url === b.url) || (a.id && b?.id && a.id === b.id));

// The run ids (<id>-run.json) a folder holds, so the caller can ask which to bring in.
export function runIdsIn(src) {
  const dir = resolve(src);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`${src} is not a folder on this machine`);
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile() && d.name.endsWith(RUN) && d.name.length > RUN.length && NAME.test(d.name)).map((d) => d.name.slice(0, -RUN.length)).sort();
}

// from: values for the remote reference that win over remote.json ({ provider, url, id }, any may be undefined).
export function importDir(src, { root = mirrorDir(), from = {}, expectKey, only } = {}) {
  const dir0 = resolve(src);
  if (!existsSync(dir0) || !statSync(dir0).isDirectory()) throw new Error(`${src} is not a folder on this machine`);
  const entries = readdirSync(dir0, { withFileTypes: true });
  const names = entries.filter((d) => d.isFile()).map((d) => d.name);
  const ignored = entries.filter((d) => !d.isFile()).map((d) => d.name); // links, folders and the like are never followed or copied
  if (names.length > MAX_FOLDER_FILES) throw new Error(`the folder holds more than ${MAX_FOLDER_FILES} files`);
  const heldIds = names.filter((n) => n.endsWith(RUN) && n.length > RUN.length && NAME.test(n)).map((n) => n.slice(0, -RUN.length));
  const chosen = only ? new Set(only) : null; // run ids; the rest of the folder is left alone
  const missing = chosen ? [...chosen].filter((id) => !heldIds.includes(id)) : [];
  if (missing.length) throw new Error(`not in ${src}: ${missing.join(", ")}`);
  const runFiles = names.filter((n) => heldIds.includes(n.slice(0, -RUN.length)) && n.endsWith(RUN) && (!chosen || chosen.has(n.slice(0, -RUN.length))));
  if (!runFiles.length) throw new Error(`no run files (*${RUN}) in ${src}`);
  // A clip or screenshot goes to the run with the longest id that fits its name (runs "R-1" and "R-1-teamb" share a prefix).
  const ownerOf = (name) => heldIds.filter((id) => belongs(name, id)).sort((a, b) => b.length - a.length)[0];
  // The size limit counts what would be copied: the chosen runs' files, not runs left alone in the folder.
  const wanted = names.filter((n) => (n.endsWith(RUN) ? runFiles.includes(n) : chosen ? chosen.has(ownerOf(n)) : true));
  if (wanted.reduce((n, f) => n + statSync(join(dir0, f)).size, 0) > MAX_FOLDER_BYTES) throw new Error(`the chosen runs hold more than ${Math.round(MAX_FOLDER_BYTES / 1024 ** 2)} MiB`);

  let manifest = {};
  if (names.includes("remote.json")) {
    manifest = readJson(join(dir0, "remote.json"), "remote.json", MAX_MANIFEST);
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new Error("remote.json must hold one JSON object");
    if (Object.keys(manifest.files ?? {}).length > MAX_FILES) throw new Error(`remote.json lists more than ${MAX_FILES} files`);
  }
  // What the caller gave wins over remote.json. A reference that is given but unusable is an error, not silently dropped.
  const given = Object.fromEntries(Object.entries(from).filter(([, v]) => v !== undefined));
  if (given.url !== undefined && !httpsUrl(given.url)) throw new Error("--url must be an https link without spaces, quotes or credentials");
  const folder = ref({ ...manifest, ...given });
  if ((manifest.url || manifest.id || Object.keys(given).length) && !folder) throw new Error("the remote reference needs an https url or an id (and --provider only goes with one)");

  // Every run file must be valid, and all must name the same ticket: the folder it lands in is that ticket's key.
  const runs = runFiles.map((file) => {
    let run;
    run = readJson(join(dir0, file), file, MAX_RUN);
    const runId = file.slice(0, -RUN.length);
    if (run?.runId !== runId) throw new Error(`${file}: its runId is "${run?.runId}", expected "${runId}"`);
    return { file, runId, key: run?.ticket?.key, run };
  });
  const key = runs[0].key;
  if (typeof key !== "string" || !NAME.test(key) || key.startsWith(".") || runs.some((r) => r.key !== key)) throw new Error(`the run files must all name one ticket key (ticket.key), found: ${[...new Set(runs.map((r) => r.key))].join(", ")}`);

  for (const r of runs) {
    const problems = validateRun(r.run);
    if (problems.length) throw new Error(`${r.file} is not a valid run (${problems.slice(0, 3).join("; ")}${problems.length > 3 ? "; ..." : ""})`);
  }

  if (expectKey !== undefined && key !== expectKey) throw new Error(`these runs belong to ${key}, not ${expectKey}`);
  const dir = join(root, key);
  mkdirSync(dir, { recursive: true });
  // Checked before anything is copied: a broken usage file must not block the evidence, so it is left out and listed as ignored.
  const usageFiles = names.filter((name) => {
    const base = usageBase(name);
    if (base === null || !NAME.test(name) || !runs.some((r) => r.runId === base || r.runId.startsWith(`${base}-`))) return false;
    try { const u = readJson(join(dir0, name), name, MAX_MANIFEST); return !!u && typeof u === "object" && !Array.isArray(u); } catch { ignored.push(name); return false; }
  });
  const out = { key, dir, runs: [], skipped: [], conflicts: [], ignored, media: { copied: [], already: 0 }, usage: [] };
  const copy = (name) => {
    if (existsSync(join(dir, name))) return false;
    copyFileSync(join(dir0, name), join(dir, name), constants.COPYFILE_EXCL);
    return true;
  };
  const seen = new Set();
  for (const r of runs) {
    if (!copy(r.file)) out.skipped.push(r.file);
    for (const name of names.filter((n) => ownerOf(n) === r.runId && !seen.has(n))) {
      seen.add(name);
      if (copy(name)) out.media.copied.push(name); else out.media.already++;
    }
    // The session usage file is recorded with the first run it belongs to.
    const ownsUsage = (n) => usageFiles.includes(n) && runs.find((x) => x.runId === usageBase(n) || x.runId.startsWith(`${usageBase(n)}-`)) === r;
    const files = Object.fromEntries(Object.entries(manifest.files ?? {}).filter(([n]) => ownerOf(n) === r.runId || ownsUsage(n)));
    if (folder || Object.keys(files).length) {
      // An existing marker for another remote is never rewritten: that would turn local-only files into "held remotely".
      const have = readPublish(join(dir, `${r.runId}-publish.json`))?.remote;
      if (have && (have.url || have.id) && !sameRemote(have, folder)) out.conflicts.push(r.runId);
      else recordPublish(join(dir, r.file), { remote: folder ?? undefined, files });
    }
    out.runs.push({ runId: r.runId, remoteFiles: Object.keys(files).length });
  }
  for (const name of usageFiles) if (copy(name)) out.usage.push(name);
  return out;
}
