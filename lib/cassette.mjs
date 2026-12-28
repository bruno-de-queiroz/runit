// Cassettes: one folder per client holding what `play` must know about that client's product (cassette.md, instructions for the
// agent), cassette.json (the header: which hosts it applies to) and flowHelpers.js (code the browser flow runs). This file reads,
// checks, lists, matches and exports them. Cassettes come from three places, all trusted by an explicit act of the runner: the
// plugin's own folder, ~/.runit/cassettes, and the sources added with `source add` (lib/sources.mjs).
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FACT_SECTIONS, factsErrors, OPTIONAL_SECTIONS, oneLine, renderCassetteMd } from "./facts.mjs";
import { hostOf, hostScore, validHostGlob } from "./glob.mjs";
import { userCassettesDir } from "./home.mjs";
import { sourceRoots } from "./sources.mjs";
import { text } from "./url.mjs";

export const SECTIONS = FACT_SECTIONS.filter(([k]) => !OPTIONAL_SECTIONS.has(k)).map(([, title]) => title); // the ones every cassette.md must have
export const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const KEYS = ["cassette", "client", "summary", "version", "match", "neverHosts", "inputs"];
// The parameters a cassette asks the runner for, on top of the three the run itself has (ticket, environment, journeys).
const INPUT_NAME = /^[a-z][A-Za-z0-9]{0,19}$/, MAX_INPUTS = 8, INPUT_TEXT = { label: 40, plural: 40, hint: 160, default: 60 };
export const RESERVED_INPUTS = ["key", "env", "journeys", "cassette", "dryRun", "session", "answers", "since", "restart", "params", "constructor", "prototype", "toString", "valueOf", "hasOwnProperty"];
// A value the runner types for a parameter, or a journey's name: one short plain line, letters and digits first.
export const PLAIN_VALUE = /^[\p{L}\p{N}][\p{L}\p{N} _.&()-]{0,59}$/u;
const MAX_FILES = 300, MAX_BYTES = 5 * 1024 * 1024, MAX_HEADER = 64 * 1024;
export const pluginCassettes = () => fileURLToPath(new URL("../cassettes", import.meta.url));

const MAX_TEXT = 1024 * 1024;
// A text file of the folder, read only when it is a plain file of a sane size (never through a link).
function readText(dir, f) {
  const p = join(dir, f), st = lstatSync(p);
  if (!st.isFile()) throw new Error("not a plain file");
  if (st.size > MAX_TEXT) throw new Error("larger than 1 MB");
  return readFileSync(p, "utf8");
}
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

// The header's problems, as plain sentences; an empty list means valid. `name` is the folder it lives in.
export function headerErrors(h, name) {
  if (!isObj(h)) return ["cassette.json must hold one JSON object"];
  const e = [];
  for (const k of Object.keys(h)) if (!KEYS.includes(k)) e.push(`cassette.json: unknown key "${k}"`);
  if (h.cassette !== name || !NAME.test(h.cassette ?? "")) e.push(`cassette.json: "cassette" must be the folder name "${name}" (lowercase letters, digits and "-")`);
  for (const [k, max] of [["client", 80], ["summary", 200]]) if (!text(h[k]) || !oneLine(h[k], max)) e.push(`cassette.json: "${k}" must be plain text of at most ${max} characters`);
  if (!/^\d+\.\d+\.\d+$/.test(h.version ?? "")) e.push('cassette.json: "version" must look like 1.0.0');
  const globs = (list, key, min) => {
    if (!Array.isArray(list) || list.length < min || list.length > 50) return e.push(`cassette.json: ${key} must be a list of ${min === 0 ? "up to" : "1 to"} 50 host patterns`);
    for (const g of list) if (!validHostGlob(g)) e.push(`cassette.json: ${key} has an invalid host pattern "${String(g).slice(0, 60)}" (a "*" stays inside one label, the last two labels are literal)`);
  };
  if (!isObj(h.match)) e.push('cassette.json: "match" must be { "hosts": [...] }');
  else globs(h.match.hosts, "match.hosts", 1);
  if (h.neverHosts !== undefined) globs(h.neverHosts, "neverHosts", 0);
  if (h.inputs !== undefined) {
    const i = h.inputs;
    if (!isObj(i)) e.push('cassette.json: "inputs" must be an object of named parameters');
    else {
      if (Object.keys(i).length > MAX_INPUTS) e.push(`cassette.json: "inputs" may hold at most ${MAX_INPUTS} parameters`);
      for (const [k, v] of Object.entries(i)) {
        if (!INPUT_NAME.test(k) || RESERVED_INPUTS.includes(k)) { e.push(`cassette.json: inputs.${k.slice(0, 30)} is not a usable name (letters and digits, starting with a lowercase letter, and not one the run itself uses)`); continue; }
        if (!isObj(v)) { e.push(`cassette.json: inputs.${k} must be an object`); continue; }
        for (const [f, val] of Object.entries(v)) {
          const max = INPUT_TEXT[f];
          if (max ? !(text(val) && val.length <= max) : !(["required", "list"].includes(f) && typeof val === "boolean")) e.push(`cassette.json: inputs.${k}.${f} is not allowed or not plain text`);
        }
        if (typeof v.label === "string" && /[<>]/.test(v.label)) e.push(`cassette.json: inputs.${k}.label must not contain "<" or ">"`);
        if (typeof v.default === "string" && !PLAIN_VALUE.test(v.default)) e.push(`cassette.json: inputs.${k}.default must be one short plain value (letters, digits, spaces and . _ & ( ) -)`);
      }
      const labels = Object.entries(i).filter(([, v]) => isObj(v)).map(([k, v]) => (typeof v.label === "string" ? v.label : k).toLowerCase());
      if (new Set(labels).size !== labels.length) e.push('cassette.json: "inputs" has two parameters with the same label');
    }
  }
  return e;
}

// flowHelpers.js runs inside the browser tool's Node process, where the host allowlist does not apply to page.request. This is a
// lint that refuses the obvious ways out of the page, not a sandbox: string-built property names get past it. The real control is
// that a source is trusted by the runner who adds it. The cassette runs inside the flow's function, so it can see the flow's own
// names; the checks that its ops do not replace core ops (compose-flow, and at run time) guard against accidents, not attacks.
const FORBIDDEN = [/\brequest\b/, /\bcontext\s*\(/, /\bstorageState\b/, /\brequire\b/, /\bprocess\b/, /\bimport\b/, /\beval\b/, /\bFunction\b/,
  /\bfetch\s*\(/, /\bscreencast\b/, /__runitRehearsed/, /\.goto\s*\((?!\s*SETTINGS\.baseUrl)/, /\bWebSocket\b/, /\bXMLHttpRequest\b/, /\bglobalThis\b/, /\bconstructor\s*\.\s*constructor\b/];
export function lintFlowHelpers(src) {
  return src.split("\n").flatMap((l, i) => FORBIDDEN.filter((re) => re.test(l)).map((re) => `flowHelpers.js:${i + 1}: uses ${re.source.replace(/\\b|\\s\*|\\\(/g, "")}, which a cassette may not call`));
}

// flowHelpers.js is one arrow expression `(h) => ...` (comments before it are fine): compose-flow puts it between two markers of
// the flow file, so it can have no module syntax and must not carry the markers itself.
export function flowShapeErrors(src) {
  const body = src.replace(/^(\s*\/\/[^\n]*\n)*/, "").trimStart();
  const e = [];
  if (!/^\(h\)\s*=>/.test(body)) e.push("flowHelpers.js: after the leading comments it must be one expression starting with (h) =>");
  if (/\/\*\s*cassette:/.test(src)) e.push("flowHelpers.js: contains a compose marker");
  if (/\bexport\b/.test(src)) e.push("flowHelpers.js: module syntax (export) is not allowed");
  return e;
}

// Everything under a cassette folder, never following a link. Returns { files: [relative paths], errors }.
function walk(dir) {
  const files = [], errors = [];
  let bytes = 0, many = false;
  (function go(d, rel) {
    for (const n of readdirSync(d)) {
      const p = join(d, n), r = rel ? `${rel}/${n}` : n, st = lstatSync(p);
      if (st.isSymbolicLink()) errors.push(`${r}: a link (cassettes hold plain files only)`);
      else if (st.isDirectory()) go(p, r);
      else if (!st.isFile()) errors.push(`${r}: not a regular file`);
      else if (/storage.*\.json$/i.test(n)) errors.push(`${r}: a saved browser login must never be part of a cassette`);
      else { files.push(r); bytes += st.size; }
      if (files.length > MAX_FILES) { if (!many) errors.push(`more than ${MAX_FILES} files`); many = true; return; }
    }
  })(dir, "");
  if (bytes > MAX_BYTES) errors.push(`larger than ${MAX_BYTES / 1024 / 1024} MB`);
  return { files, errors };
}

// Reads one cassette folder: { name, dir, header, files, errors }. Never throws for a bad cassette; the problems are the errors.
export function inspectCassette(dir, name = basename(dir)) {
  let files = [], errors = [];
  try { ({ files, errors } = walk(dir)); } catch (e) { errors = [`the folder cannot be read (${e.code ?? e.message})`]; }
  let header = null;
  try {
    if (lstatSync(join(dir, "cassette.json")).size > MAX_HEADER) throw new Error("larger than 64 KB");
    header = JSON.parse(readText(dir, "cassette.json"));
    errors.push(...headerErrors(header, name));
  } catch (e) { errors.push(`cassette.json: ${e.code === "ENOENT" ? "missing" : e.message}`); }
  let md = null;
  try {
    md = readText(dir, "cassette.md");
    for (const s of SECTIONS) if (!new RegExp(`^## ${s}\\s*$`, "m").test(md)) errors.push(`cassette.md: missing the section "## ${s}"`);
  } catch (e) { errors.push(`cassette.md: ${e.code === "ENOENT" ? "missing" : e.message}`); }
  if (files.includes("facts.json")) { // a recorded cassette: cassette.md must be exactly what facts.json and the header render to
    try {
      const facts = JSON.parse(readText(dir, "facts.json")), bad = factsErrors(facts);
      errors.push(...bad);
      if (!bad.length && md !== null && isObj(header) && !headerErrors(header, name).length && md.replace(/\r\n/g, "\n") !== renderCassetteMd(header, facts)) errors.push(`cassette.md: differs from facts.json (run: record render ${name})`);
    } catch (e) { errors.push(`facts.json: ${e.message}`); }
  }
  if (files.includes("flowHelpers.js")) { try { const src = readText(dir, "flowHelpers.js"); errors.push(...flowShapeErrors(src), ...lintFlowHelpers(src)); } catch (e) { errors.push(`flowHelpers.js: ${e.message}`); } }
  return { name, dir, header: isObj(header) ? header : null, files, errors };
}

// What must not be committed to a shared repo: contact details, credentials, ids, ticket keys. Reports kind and place, never the value.
const SHARE = [
  ["a hidden or line-separating character", /[\p{Cf}\p{Co}\p{Zl}\p{Zp}\u0085]/u],
  ["an email address", /[\w.+-]+@[a-z][\w-]*\.[a-z][\w.-]*/i],
  ["a token or key", /\b(?:ghp_|gho_|ghs_|github_pat_|xox[abprs]-|sk[-_]|AKIA|AIza)[-_A-Za-z0-9]{10,}|Bearer\s+[\w.~+/-]{16,}|eyJ[\w-]+\.[\w-]+\.[\w-]+/],
  ["a secret assignment", /(?:password|passwd|secret|token|api[_-]?key)["']?\s*[:=]\s*["']?(?![A-Za-z_$][\w$]*[.(])[^\s"',;]{6,}/i],
  ["a long random string", /(?=[A-Za-z0-9+/]*\d)(?=[A-Za-z0-9+/]*[a-z])(?=[A-Za-z0-9+/]*[A-Z])[A-Za-z0-9+/]{40,}/],
  ["an id", /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
  ["a ticket key", /\b(?!(?:ISO|UTF|SHA|MD|RFC|CVE|TLS|SSL|WCAG|AES|RSA|IEEE|BCP|UTC|GMT|ECMA|ES|HTTP|HS|EN|DIN|ANSI|PCI|GDPR|OAUTH)-)[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/],
];
// Every finding of the share scan as { kind, file, line }.
function scanFiles(c) {
  return c.files.filter((f) => !/\.(png|jpe?g|gif|webm|webp|ico|woff2?)$/i.test(f)).flatMap((f) =>
    (() => { try { return readText(c.dir, f); } catch { return ""; } })().split("\n").flatMap((l, i) => SHARE.filter(([, re]) => re.test(l)).map(([kind]) => ({ kind, file: f, line: i + 1 }))));
}
export const shareFindings = (c) => scanFiles(c).map((x) => `${x.file}:${x.line}: looks like ${x.kind}`);

// What a source's cassette must not hold even for the runner's own use: credentials. Shown (never blocking) when a source is added
// or updated, so a leaked secret in someone else's repository is noticed. Kind and place only, never the value.
const SECRET_KINDS = ["a token or key", "a secret assignment", "a long random string"];
export const secretFindings = (c) => scanFiles(c).filter((x) => SECRET_KINDS.includes(x.kind)).map((x) => ({ file: x.file, line: x.line, kind: x.kind }));

const isDir = (p) => { try { return lstatSync(p).isDirectory(); } catch { return false; } };

// Every cassette folder (one holding a cassette.json) in one root, in name order. Folders starting with "." or "_" are not cassettes.
function inRoot(root) {
  if (!isDir(root.dir)) return [];
  return readdirSync(root.dir).sort().filter((n) => !/^[._]/.test(n) && isDir(join(root.dir, n)) && existsSync(join(root.dir, n, "cassette.json")))
    .map((n) => ({ ...inspectCassette(join(root.dir, n), n), origin: root.origin }));
}

// All cassettes of every trusted place. A name that exists twice is invalid in both, so no source can shadow another silently.
export function listCassettes() {
  const roots = [{ origin: "plugin", dir: pluginCassettes() }, { origin: "user", dir: userCassettesDir() }, ...sourceRoots()];
  const all = roots.flatMap(inRoot);
  for (const c of all) {
    const twins = all.filter((o) => o !== c && o.name === c.name);
    if (twins.length) c.errors.push(`the name "${c.name}" is also in ${twins.map((t) => t.origin).join(", ")}; keep one`);
  }
  return all;
}

// The parameters a cassette declares, ready to show: [{ name, label, plural?, hint?, default?, required, list }]. A parameter with a plural takes
// several values (a list) unless it says otherwise; the label falls back to the name.
export function inputsOf(c) {
  if (c?.errors?.length || !isObj(c?.header?.inputs)) return [];
  return Object.entries(c.header.inputs).map(([name, v]) => ({ name, label: v.label ?? name[0].toUpperCase() + name.slice(1), ...(v.plural ? { plural: v.plural } : {}), ...(v.hint ? { hint: v.hint } : {}), ...(v.default !== undefined ? { default: v.default } : {}), required: v.required === true, list: v.list ?? v.plural !== undefined }));
}

// The labels of the parameters the named cassette marks required, so a run made with it can be checked to carry each one. A cassette that is not
// here (or is broken) asks for nothing: the run is then checked only for what the run file itself must hold.
export function requiredLabels(name, cassettes = listCassettes()) {
  const c = typeof name === "string" ? cassettes.find((x) => x.name === name) : undefined;
  return inputsOf(c).filter((d) => d.required).map((d) => d.label);
}

// Which cassette applies to this environment: by the host only, no model. One best match, a tie, none, or "never": a cassette's
// neverHosts names the host, so the environment must not be tested at all. Matches from more than one place are a tie, so a newly
// added source can never take a host from another by writing a more specific pattern: the runner chooses.
// `chosen` is the name of a cassette the runner picked up front: it is used instead of the match by host, but a host some cassette forbids is still refused,
// and a name that does not exist or is not valid is `kind: "unknown"` / "invalid" so the caller can say so.
export function matchCassette(env, cassettes = listCassettes(), chosen = "") {
  const host = hostOf(env);
  if (!host) return { host: null, kind: "none", best: [] };
  const valid = cassettes.filter((c) => c.errors.length === 0);
  // A cassette that is broken for another reason still keeps its never-list: breaking it must not lift the block.
  const never = cassettes.filter((c) => Array.isArray(c.header?.neverHosts) && c.header.neverHosts.some((g) => hostScore(g, host)));
  if (never.length) return { host, kind: "never", best: never };
  if (chosen) {
    const c = cassettes.find((x) => x.name === chosen);
    return { host, kind: !c ? "unknown" : c.errors.length ? "invalid" : "one", best: c && !c.errors.length ? [c] : [] };
  }
  const scored = valid.map((c) => ({ c, score: Math.max(...c.header.match.hosts.map((g) => hostScore(g, host))) })).filter((x) => x.score > 0);
  const top = Math.max(0, ...scored.map((x) => x.score));
  const best = scored.filter((x) => x.score === top).map((x) => x.c);
  const places = new Set(scored.map((x) => x.c.origin));
  if (places.size > 1) return { host, kind: "tie", best: scored.map((x) => x.c) };
  return { host, kind: best.length === 0 ? "none" : best.length === 1 ? "one" : "tie", best };
}

// Copies a cassette folder (regular files only, validated first) to <to>/<name>. Never commits or pushes. An existing folder of
// that name is replaced only with force.
export function exportCassette(c, to, { force = false } = {}) {
  if (c.errors.length) throw new Error(`${c.name} is not valid: ${c.errors[0]}`);
  const root = resolve(to), dest = join(root, c.name);
  const inside = (a, b) => a === b || a.startsWith(b + "/");
  const [d, own] = [realpathSyncSafe(dest), realpathSyncSafe(c.dir)];
  if (inside(d, own) || inside(own, d) || inside(realpathSyncSafe(root), own)) throw new Error("that folder and the cassette's own folder overlap");
  if (existsSync(dest)) {
    if (!force) throw new Error(`${dest} already exists; use --force to replace it`);
    if (!isDir(dest)) throw new Error(`${dest} is not a plain folder`);
    rmSync(dest, { recursive: true });
  }
  for (const f of c.files) {
    const target = join(dest, f);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(c.dir, f), target);
  }
  return dest;
}
const realpathSyncSafe = (p) => { try { return realpathSync(p); } catch { return p; } };
