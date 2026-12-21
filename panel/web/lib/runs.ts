import { z } from "zod";
import { api } from "./api";
import { Status } from "./types";

// What /api/runs returns, checked once where it enters the page. Everything below is pure functions on these shapes.
const Marker = z.object({
  seconds: z.number(), at: z.string(), kind: z.string(), ac: z.string().nullable().optional(), acStatus: Status.nullable().optional(),
  step: z.number().nullable().optional(), label: z.string().optional(), expected: z.string().optional(), observed: z.string().optional(), screenshot: z.string().nullable().optional(),
  console: z.array(z.unknown()).optional(), network: z.array(z.unknown()).optional(),
});
const Usage = z.object({ model: z.string().nullable().optional(), calls: z.number(), input: z.number(), output: z.number(), cacheWrite: z.number(), cacheRead: z.number() });
export type Usage = z.infer<typeof Usage>;
const Remote = z.object({ url: z.string().optional(), id: z.string().optional(), provider: z.string().optional(), at: z.string().optional() }).loose(); // keeps `files`: freeable() and remoteHref() read it
export const Run = z.object({
  id: z.string(), key: z.string(), slug: z.string(), runId: z.string(), group: z.string(), current: z.boolean(),
  ticket: z.object({ key: z.string().optional(), title: z.string().optional(), url: z.string().optional(), provider: z.string().optional() }).partial().optional(),
  env: z.object({ host: z.string(), name: z.string().optional(), url: z.string().optional(), journey: z.string().optional(), journeyName: z.string().optional(), cassette: z.string().optional(), params: z.array(z.object({ label: z.string(), value: z.string() })) }),
  mode: z.string().optional(), runner: z.string().optional(), startedAt: z.string().optional(), finishedAt: z.string().nullable().optional(),
  counts: z.record(z.string(), z.number()).transform((c) => c as Partial<Record<Status, number>>),
  effort: Usage.nullable().optional().catch(null),
  markers: z.array(Marker), clips: z.array(z.object({ id: z.string(), url: z.string().optional(), name: z.string(), size: z.number().optional(), team: z.string().optional() })),
  remoteClips: z.array(z.object({ id: z.string().optional(), url: z.string().optional(), name: z.string().optional() }).loose()).optional(), shots: z.record(z.string(), z.string()),
  acs: z.array(z.object({ id: z.string(), text: z.string(), status: Status, reason: z.string(), sourceQuote: z.string(), steps: z.number(), shots: z.array(z.string()), carried: z.boolean().optional(), na: z.boolean().optional(), absent: z.boolean().optional(), fromAt: z.string().optional() })),
  questions: z.array(z.object({ severity: z.string().optional(), text: z.string(), ac: z.string().nullable(), screenshot: z.string().nullable() })),
  publish: z.object({ remote: Remote.optional() }).loose().nullable().optional(),
});
export type Run = z.infer<typeof Run>;
export const Ticket = z.object({ key: z.string(), localPath: z.string(), runs: z.array(Run), error: z.string().optional() });
export type Ticket = z.infer<typeof Ticket>;
const Runs = z.object({ localDir: z.string(), loadedAt: z.string(), keys: z.array(Ticket) });

export const loadRuns = async (refresh = false) => Runs.parse(await api(`/api/runs${refresh ? "?refresh=1" : ""}`));

// ---- counts and verdicts ----
export const ORDER: Status[] = ["FAIL", "BLOCKED", "UNVERIFIABLE", "PASS", "NOT_RUN"];
export type Counts = Partial<Record<Status, number>>;
export const sum = (runs: Run[]): Counts => runs.reduce<Counts>((a, r) => { for (const [s, n] of Object.entries(r.counts) as [Status, number][]) a[s] = (a[s] ?? 0) + n; return a; }, {});
export const worst = (c: Counts): Status => ORDER.find((s) => c[s]) ?? "NOT_RUN";
export const current = (t: Ticket) => t.runs.filter((r) => r.current);
export type Tab = "all" | "fail" | "unverified" | "pass";
export const TABS: [Tab, string][] = [["all", "All"], ["fail", "Failing"], ["unverified", "Not fully verified"], ["pass", "Passing"]];
// Criteria not run do not count against a ticket that has passes and no failures.
export const classify = (t: Ticket): Exclude<Tab, "all"> | "none" => { if (!t.runs.length) return "none"; const c = sum(current(t)); return c.FAIL ? "fail" : c.BLOCKED || c.UNVERIFIABLE || !c.PASS ? "unverified" : "pass"; };

// ---- where things are ----
// What the cassette asked for (team, project, locale...) as { label, value }: the run knows no names of its own for them.
export const paramOf = (r: Run, label: string) => r.env.params.find((p) => p.label === label)?.value ?? "";
export const paramsLine = (r: Run) => r.env.params.map((p) => p.value).join(" · ");
export const journeyName = (r: Run) => r.env.journeyName || r.slug;
export const held = (r: Run) => !!(r.publish?.remote?.url || r.publish?.remote?.id);
export const remoteOf = (t: Ticket) => { const m = t.runs.map((r) => r.publish?.remote).find((x) => x?.url); return m ? { url: m.url, provider: m.provider } : null; };
export const localFiles = (r: Run) => [...r.clips.map((c) => c.name), ...Object.entries(r.shots).filter(([, id]) => !id.startsWith("r:")).map(([n]) => n)];
export const onlyRemote = (r: Run) => !!r.remoteClips?.length || Object.values(r.shots).some((id) => id.startsWith("r:"));
// A run is what the teams of one session did together; the list and the detail page show runs, not team files.
export const runsOf = (t: Ticket) => [...Map.groupBy(t.runs, (x) => x.group).values()];
export const lastRun = (t: Ticket) => t.runs.map((r) => r.startedAt).filter(Boolean).sort().at(-1) ?? "";

// ---- list: filter, search, sort (the state is in the URL) ----
export type Filters = { journey?: string; env?: string; cassette?: string; q?: string; p?: Record<string, string> };
export function matching(tickets: Ticket[], f: Filters): Ticket[] {
  const q = (f.q ?? "").toLowerCase(), wanted = Object.entries(f.p ?? {}), narrowed = !!(f.journey || f.env || f.cassette || wanted.length);
  return tickets.map((t) => ({ ...t, runs: t.runs.filter((r) => (!f.journey || r.env.journeyName === f.journey) && (!f.env || r.env.host === f.env) && (!f.cassette || r.env.cassette === f.cassette) && wanted.every(([label, value]) => paramOf(r, label) === value)) }))
    .filter((t) => (t.runs.length || !narrowed) && (!q || [t.key, ...t.runs.flatMap((r) => [r.ticket?.title, r.env.journeyName, r.env.cassette, ...r.env.params.map((p) => p.value), r.env.host, r.runner])].join(" ").toLowerCase().includes(q)));
}
export type Sort = { sort: "ticket" | "last"; dir: "asc" | "desc" };
export const DEFAULT_DIR = { ticket: "asc", last: "desc" } as const;
export function sorted(ts: Ticket[], { sort, dir }: Sort): Ticket[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...ts].sort((a, b) => {
    if (sort === "ticket") return sign * a.key.localeCompare(b.key, undefined, { numeric: true });
    const x = lastRun(a), y = lastRun(b);
    if (!x !== !y) return x ? -1 : 1; // tickets that never ran stay at the bottom either way
    return sign * x.localeCompare(y) || a.key.localeCompare(b.key, undefined, { numeric: true });
  });
}
// The parameters worth a filter: every label the runs carry, most used first, each with its values.
export const paramOptions = (tickets: Ticket[]) => {
  const runs = tickets.flatMap((t) => t.runs), labels = new Map<string, number>();
  for (const r of runs) for (const p of r.env.params) labels.set(p.label, (labels.get(p.label) ?? 0) + 1);
  return [...labels].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label]) => ({ label, values: distinct(tickets, (r) => paramOf(r, label)) }));
};
export const distinct = (tickets: Ticket[], pick: (r: Run) => string | undefined) => [...new Set(tickets.flatMap((t) => t.runs.map(pick)).filter((v): v is string => !!v))].sort();

// ---- the detail page ----
export const byStart = (a: Run, b: Run) => String(a.startedAt).localeCompare(String(b.startedAt));
export const freeable = (r: Run) => { const f = localFiles(r), on = (r.publish?.remote as { files?: Record<string, unknown> } | undefined)?.files ?? {}; return f.length > 0 && f.every((n) => on[n]); };
// A file held only remotely has the id "r:<file name>" (lib/listing.mjs); its link is in the run's marker.
export const remoteHref = (r: Run, id: string) => { const u = ((r.publish?.remote as { files?: Record<string, { url?: string }> } | undefined)?.files?.[id.slice(2)]?.url) ?? ""; return /^https:\/\//.test(u) ? u : ""; };
// A check that passed its own assertion can still sit inside a criterion whose verdict is FAIL or BLOCKED: reviewers hunt for problems, so it is drawn by the verdict.
export type Shown = "pass" | "fail" | "error" | "question";
export const shownKind = (m: Run["markers"][number]): Shown => (m.kind === "pass" && m.acStatus === "FAIL" ? "fail" : m.kind === "pass" && m.acStatus === "BLOCKED" ? "error" : (m.kind as Shown));
export const journeyOf = (a: { id: string }) => /^([A-Z])\d+$/.exec(a.id)?.[1] ?? null;
export const baseName = (n: string) => n.split(/[\\/]/).pop() ?? n;
