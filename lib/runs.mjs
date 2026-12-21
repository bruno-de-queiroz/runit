// Turns the listing of a ticket folder (lib/listing.mjs reads it from the local mirror) into the run list the panel shows.
// It never talks to any remote service.
// Layout it expects (written by the skill, see skills/play/references/publish.md):
//   <folder>/<KEY>/<runId>-run.json, the clips and screenshots it names, <runId>.webm, <runId>-<name>.png
// run.json is the source of truth; nothing here is stored.
import { baseName } from "../lib/platform.mjs";
import { buildMarkers } from "../skills/play/scripts/tag-media.mjs";

const isRunFile = (name) => /-run\.json$/.test(name);
// The run's id is the file's name without "-run.json"; it doubles as the run's slug in the panel.
const slugOf = (runFile) => runFile.name.replace(/-run\.json$/, "");

// A run's clips: the files its run.json names, plus the clip named after its runId (<runId>.webm), so two runs of
// one team never share a clip. One clip per run.
export function teamClips(run, files) {
  const named = run.video?.path ? baseName(run.video.path) : null;
  const own = files.find((f) => f.name.endsWith(".webm") && f.name === named) ?? files.find((f) => !!run.runId && f.name === `${run.runId}.webm`);
  return own ? [{ id: own.id, name: own.name, size: Number(own.size ?? 0) }] : [];
}

// run.json may say "evidence/x.png" or "x.png"; files are named "<runId>-x.png".
// The last, loose match (any file ending in the name) never takes a file that belongs to another run of the folder:
// `others` are the other runs' ids, and a file starting with one of them is theirs unless it also starts with ours.
export function findShot(name, images, runId = "", others = []) {
  const n = baseName(name);
  const mine = (f) => (runId && f.name.startsWith(`${runId}-`)) || !others.some((id) => f.name.startsWith(`${id}-`));
  return images.find((f) => f.name === n) ?? (runId ? images.find((f) => f.name === `${runId}-${n}`) : null) ?? images.find((f) => f.name.endsWith(n) && mine(f)) ?? null;
}

// What a run's cassette asked for, as `env.params: [{ label, value }]`. Anything that is not a pair of texts is left out, so one malformed run cannot break the list.
export const paramsOf = (env) => (Array.isArray(env?.params) ? env.params.filter((x) => typeof x?.label === "string" && typeof x?.value === "string") : []);
export const paramOf = (env, label) => env?.params?.find((p) => p.label === label)?.value ?? "";

export function summarize(key, folder, runFile, run, files, others = []) {
  const slug = slugOf(runFile);
  const images = files.filter((f) => f.mimeType?.startsWith("image/"));
  const doc = buildMarkers(run);
  const shots = {};
  for (const m of doc.markers) {
    const f = m.screenshot && findShot(m.screenshot, images, run.runId, others);
    if (f) shots[m.screenshot] = f.id;
  }
  for (const ac of run.acs ?? []) for (const s of ac.steps ?? []) {
    const f = s.screenshot && findShot(s.screenshot, images, run.runId, others);
    if (f) shots[s.screenshot] = f.id;
  }
  return {
    id: runFile.id,
    key,
    folderId: folder.id,
    modifiedTime: runFile.modifiedTime,
    slug,
    runId: run.runId,
    session: typeof run.session === "string" && run.session ? run.session : undefined,
    ticket: run.ticket,
    env: { ...run.env, cassette: typeof run.env?.cassette === "string" ? run.env.cassette : undefined, params: paramsOf(run.env), host: (() => { try { return new URL(run.env?.url).host; } catch { return run.env?.url ?? ""; } })() },
    mode: run.mode,
    runner: run.runner,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt ?? null,
    counts: doc.counts,
    markers: doc.markers,
    effort: run.effort ?? null,
    clips: teamClips(run, files),
    shots,
    // screenshots are listed per criterion and question so the panel can show each one where it belongs
    acs: (run.acs ?? []).map((a) => ({ id: a.id, text: a.text ?? a.title ?? "", status: a.status, reason: a.reason ?? "", sourceQuote: a.sourceQuote ?? "", steps: (a.steps ?? []).length, shots: [...new Set((a.steps ?? []).map((st) => st.screenshot).filter(Boolean))] })),
    questions: (run.questions ?? []).map((q) => ({ severity: q.severity, text: q.text, ac: q.relatedAc ?? null, screenshot: q.screenshot || null })),
  };
}

// Newest first. `current` marks the newest result of each journey + parameters combination: the older ones are history and
// do not count toward the ticket's verdicts, and neither does a run that a newer one replaces. `group` is the testing session
// (`run.session`, the id its journeys share): "0" is the session that ran last, "1" the one before, and so on. A run that names
// no session joins the one before it when it started within 30 minutes of that run's end (journeys are tested back to back).
const SAME_SESSION_MS = 30 * 60_000;
const comboOf = (r) => `${paramsOf(r.env).map((p) => `${p.label}=${p.value}`).sort().join(";")}|${r.env?.journeyName || r.slug}`;
export function orderRuns(runs) {
  // By instant, not by text: start times may carry different UTC offsets.
  const when = (r) => Date.parse(r.startedAt ?? r.modifiedTime ?? "") || 0;
  runs.sort((a, b) => when(b) - when(a));
  // A run can name older runs it replaces (`env.replaces`: run ids): those are history even if they are the newest of their
  // own team + project, so a renamed or draft team does not keep its old verdicts alive. Only a newer run can replace.
  const replaced = new Set();
  const seen = new Map();
  for (const r of runs) {
    const who = comboOf(r);
    const n = Math.max(seen.get(who) ?? 0, replaced.has(r.runId) ? 1 : 0);
    if (Array.isArray(r.env?.replaces)) for (const id of r.env.replaces) replaced.add(id);
    seen.set(who, n + 1);
    r.current = n === 0;
  }
  const key = new Map(runs.map((r) => [r, r.session]));
  let chain = null, end = 0;
  for (const r of runs.filter((x) => !x.session).reverse()) { // oldest first
    if (!chain || when(r) - end > SAME_SESSION_MS) chain = `~${r.runId}`;
    key.set(r, chain);
    end = Math.max(end, Date.parse(r.finishedAt ?? "") || when(r));
  }
  const order = [...new Set(runs.map((r) => key.get(r)))]; // runs are newest first, so a session ranks by its newest run
  for (const r of runs) r.group = String(order.indexOf(key.get(r)));
  return runs;
}

// Every run lists the ticket's whole set of criteria, each with its newest real verdict for that team + project:
//  - the run's own verdict, if it recorded one (anything but NOT_RUN);
//  - else the newest older run of the same team + project that did (marked `carried`, with where it came from), so a
//    later run that covers a single criterion does not hide what earlier runs found;
//  - else NOT_RUN (the run's own, or `absent` when the run never listed it).
// `counts` is recomputed from that list, absent criteria excluded. `runs` is newest first, so the newest wording wins.
// A journey is a team (or teams that share one); its letter leads every AC id it owns: A1, A2 belong to journey A.
export const journeyOf = (id) => String(id).match(/^([A-Z])\d+$/)?.[1] ?? null;

export function fillAcs(runs) {
  const all = new Map();
  for (const r of runs) for (const a of r.acs) if (!all.has(a.id)) all.set(a.id, a);
  const own = runs.map((r) => new Map(r.acs.map((a) => [a.id, a]))); // before anything is filled in
  runs.forEach((r, i) => {
    const acs = [];
    for (const [id, a] of all) {
      const mine = own[i].get(id);
      // A criterion of another journey is not this team's to run: kept in the list, never counted or carried over.
      if (r.env?.journey && journeyOf(id) && journeyOf(id) !== r.env.journey) { acs.push({ ...(mine ?? a), status: "NOT_RUN", na: true, reason: "Not applicable: it belongs to another journey.", shots: [] }); continue; }
      if (mine && mine.status !== "NOT_RUN") { acs.push(mine); continue; }
      const j = runs.findIndex((o, k) => k > i && comboOf(o) === comboOf(r) && own[k].get(id) && own[k].get(id).status !== "NOT_RUN");
      if (j > -1) {
        const from = own[j].get(id);
        for (const n of from.shots ?? []) if (runs[j].shots?.[n]) (r.shots ??= {})[n] = runs[j].shots[n];
        acs.push({ ...from, carried: true, fromAt: runs[j].startedAt });
      } else acs.push(mine ?? { id, text: a.text, status: "NOT_RUN", reason: "No verdict was recorded for this criterion in this run.", sourceQuote: a.sourceQuote, steps: 0, shots: [], absent: true });
    }
    r.acs = acs.sort((x, y) => String(x.id).localeCompare(String(y.id), undefined, { numeric: true }));
  });
  // A criterion this run did not run, but another run that counts with it (the current ones together, or the same session of an older run) did, is covered there: it is
  // not applicable here, so it is not counted as left behind. Only a criterion nobody ran stays NOT_RUN.
  const ran = (o, id) => o.acs.some((a) => a.id === id && !a.na && a.status !== "NOT_RUN");
  for (const r of runs) {
    r.acs = r.acs.map((a) => !a.na && !a.absent && a.status === "NOT_RUN" && runs.some((o) => o !== r && (r.current ? o.current : o.group === r.group) && ran(o, a.id)) ? { ...a, na: true } : a);
    r.counts = Object.fromEntries(["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"].map((st) => [st, r.acs.filter((a) => !a.absent && !a.na && a.status === st).length]));
  }
  return runs;
}

// The runs of one ticket folder, from any source with the same layout (the local mirror in lib/listing.mjs):
// `files` is the folder listing and `readRun(file)` returns a run file's parsed JSON.
export async function runsOfFolder(key, folder, files, readRun) {
  const parsed = [];
  for (const rf of files.filter((x) => isRunFile(x.name))) parsed.push({ rf, run: await readRun(rf) });
  const ids = parsed.map((p) => p.run.runId).filter(Boolean);
  return fillAcs(orderRuns(parsed.map(({ rf, run }) => summarize(key, folder, rf, run, files, ids.filter((id) => id !== run.runId)))));
}
