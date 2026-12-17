// Cassette sources: places cassettes come from besides the plugin and ~/.runit/cassettes. A source is a git address (shallow,
// hardened clone kept in ~/.runit/sources/<name>, pinned to the commit cloned) or a folder on this machine used in place.
// Adding one is the runner's act of trust: its cassette.md is read as instructions and its flowHelpers.js runs in the browser tool.
// git is the only program started here, and only with the arguments below; nothing from a source is ever executed by runit.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { run } from "./exec.mjs";
import { validHostGlob } from "./glob.mjs";
import { sourcesDir, sourcesFile } from "./home.mjs";
import { withLock } from "./lock.mjs";
import { httpsUrl } from "./url.mjs";

export const SOURCE_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Only https and ssh (RUNIT_GIT_PROTOCOLS overrides the list, for tests only); no file:, ext::, git:// or http:.
// Options, hooks, submodules and links in the checkout are all switched off.
const protocols = () => (process.env.RUNIT_GIT_PROTOCOLS || "https:ssh").split(":");
const safe = () => ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.symlinks=false", "-c", "transfer.fsckObjects=true",
  "-c", "filter.lfs.process=", "-c", "filter.lfs.smudge=", "-c", "filter.lfs.required=false", "-c", "protocol.allow=never",
  ...protocols().flatMap((p) => ["-c", `protocol.${p}.allow=always`]), "-c", "submodule.recurse=false"];
const env = () => ({ ...process.env, GIT_ALLOW_PROTOCOL: protocols().join(":"), GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1", GIT_CEILING_DIRECTORIES: sourcesDir() });
export const safeGit = (args, cwd, timeoutMs = 120_000) => run("git", [...safe(), ...args], { cwd, env: env(), timeoutMs });

// The address as written when it is one runit will clone, else null.
export function gitAddress(s) {
  const v = typeof s === "string" ? s.trim() : "";
  if (httpsUrl(v)) return v;
  if (/^ssh:\/\/([\w.-]+@)?[A-Za-z0-9][\w.-]*(:\d+)?\/[\w./~-]+$/.test(v) || /^[\w.-]+@[A-Za-z0-9][\w.-]*:[\w./~-]+$/.test(v)) return v;
  return null;
}
export const nameFrom = (addr) => basename(addr.replace(/[/:]+$/, "")).replace(/\.git$/i, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const valid = (s) => s && SOURCE_NAME.test(s.name ?? "") && ((s.kind === "git" && typeof s.url === "string" && /^[0-9a-f]{40,64}$/.test(s.pin ?? "")) || (s.kind === "path" && typeof s.path === "string"));
// Strict on purpose: an entry that is not understood stops the command instead of being dropped (and then lost on the next write).
export function readSources(file = sourcesFile()) {
  if (!existsSync(file)) return [];
  let raw;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new Error(`${file} cannot be read (${e.message}). Fix or delete it.`); }
  const list = raw?.sources ?? [];
  if (!Array.isArray(list) || !list.every(valid)) throw new Error(`${file} has an entry runit does not understand. Fix or delete it.`);
  return list;
}
function writeSources(list, file = sourcesFile()) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ sources: list }, null, 2) + "\n");
  renameSync(tmp, file);
}

const cloneDir = (name) => join(sourcesDir(), name);
// Where each registered source's cassette folders are, for lib/cassette.mjs.
export const sourceRoots = () => readSources().map((s) => ({ origin: `source ${s.name}`, dir: s.kind === "git" ? cloneDir(s.name) : s.path }));
export const where = (s) => (s.kind === "git" ? s.url : s.path);

const git = safeGit;
const need = async () => { try { await run("git", ["--version"], { timeoutMs: 8000 }); } catch { throw new Error("git is not installed or not on PATH; install it to use cassette sources"); } };

// source add. spec is an existing folder (used in place) or a git address. Returns the registered source.
export const addSource = (spec, name) => withLock("sources", () => addSourceLocked(spec, name), { waitMs: 330_000 });
async function addSourceLocked(spec, name) {
  const local = existsSync(spec) && statSync(spec).isDirectory();
  const addr = local ? null : gitAddress(spec);
  if (!local && !addr) throw new Error(`"${String(spec).slice(0, 80)}" is neither a folder on this machine nor an https or ssh git address (file:, git:// and http: are refused)`);
  const n = name ?? (local ? basename(resolve(spec)).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") : nameFrom(addr));
  if (!SOURCE_NAME.test(n)) throw new Error(`"${n}" is not a usable source name (lowercase letters, digits and "-"); give one with --name`);
  const list = readSources();
  if (list.some((s) => s.name === n)) throw new Error(`a source named "${n}" already exists; remove it first or give another --name`);
  let entry;
  if (local) entry = { name: n, kind: "path", path: realpathSync(spec) };
  else {
    await need();
    mkdirSync(sourcesDir(), { recursive: true });
    const tmp = join(sourcesDir(), `.tmp-${process.pid}-${Date.now()}`);
    try {
      await git(["clone", "--depth", "1", "--no-tags", "--single-branch", "--no-recurse-submodules", "--", addr, tmp], undefined, 300_000);
      const pin = (await git(["rev-parse", "HEAD"], tmp)).stdout.trim();
      renameSync(tmp, cloneDir(n));
      entry = { name: n, kind: "git", url: addr, pin };
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  }
  writeSources([...list, entry]);
  return entry;
}

// source update: fetches and reports what would change. The pin moves only when `apply` is the commit that was reviewed.
// Returns { state, files: [{status, path}], hosts, pin }.
export const updateSource = (name, opts) => withLock("sources", () => updateSourceLocked(name, opts), { waitMs: 330_000 });
async function updateSourceLocked(name, { apply = null } = {}) {
  const s = readSources().find((x) => x.name === name);
  if (!s) throw new Error(`no source named "${name}"`);
  if (s.kind === "path") return { state: "in-place", files: [] };
  if (apply !== null && !/^[0-9a-f]{10,64}$/.test(apply)) throw new Error("--apply needs the commit printed by the review (at least 10 hex characters)");
  await need();
  const dir = cloneDir(name);
  await git(["fetch", "--depth", "1", "--no-tags", "--no-recurse-submodules", "origin"], dir, 300_000);
  const next = (await git(["rev-parse", "FETCH_HEAD"], dir)).stdout.trim();
  if (next === s.pin) return { state: "current", files: [], pin: s.pin };
  const parts = (await git(["diff", "--name-status", "--no-renames", "--no-ext-diff", "--no-textconv", "-z", s.pin, next], dir)).stdout.split("\0").filter(Boolean);
  const files = [];
  for (let i = 0; i + 1 < parts.length; i += 2) files.push({ status: parts[i], path: parts[i + 1] });
  const hosts = [];
  for (const f of files) {
    const m = f.path.match(/^([^/]+)\/cassette\.json$/);
    if (!m || f.status === "D") continue;
    const at = async (ref) => { try { const h = JSON.parse((await git(["show", `${ref}:${m[1]}/cassette.json`], dir)).stdout).match?.hosts; return Array.isArray(h) ? h.filter(validHostGlob) : []; } catch { return []; } };
    hosts.push({ cassette: m[1], before: await at(s.pin), after: await at(next) });
  }
  if (apply === null) return { state: "available", files, hosts, pin: next };
  if (!next.startsWith(apply)) throw new Error(`upstream changed since you reviewed it (now ${next.slice(0, 10)}); run the review again`);
  await git(["reset", "--hard", next], dir);
  writeSources(readSources().map((x) => (x.name === name ? { ...x, pin: next } : x)));
  return { state: "updated", files, hosts, pin: next };
}

// source remove: forgets it, and deletes its clone (only a plain folder directly inside the sources folder).
export const removeSource = (name) => withLock("sources", () => removeSourceLocked(name));
function removeSourceLocked(name) {
  const list = readSources(), s = list.find((x) => x.name === name);
  if (!s) throw new Error(`no source named "${name}"`);
  if (s.kind === "git") {
    const dir = cloneDir(name);
    if (existsSync(dir) && !lstatSync(dir).isSymbolicLink() && dirname(realpathSync(dir)) === realpathSync(sourcesDir())) rmSync(dir, { recursive: true });
  }
  writeSources(list.filter((x) => x !== s));
  return s;
}
