import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { Button, buttonClass } from "../atoms/Button";
import { Text } from "../atoms/Text";
import { EmptyState } from "../molecules/EmptyState";
import { FilterBar } from "../molecules/FilterBar";
import { TicketTable } from "./TicketTable";
import { AgentDialog } from "./AgentDialog";
import { classify, DEFAULT_DIR, distinct, matching, paramOptions, sorted, type Tab, type Ticket } from "../../lib/runs";
import { runsQuery } from "../../lib/queries";

// The list's whole state is the URL: /?tab=fail&journey=x&p={"Team":"y"}&q=abc&sort=ticket&dir=asc. Defaults are left out. `p` holds the filters on what a cassette asked for, by label.
// Links from before the parameters (?team=, ?project=) still work: they are read as p.Team and p.Project.
export const listSearch = z.object({
  tab: z.enum(["all", "fail", "unverified", "pass"]).optional(), journey: z.string().optional(), env: z.string().optional(), q: z.string().optional(), p: z.record(z.string(), z.string()).optional(),
  team: z.string().optional(), project: z.string().optional(),
  sort: z.enum(["ticket", "last"]).optional(), dir: z.enum(["asc", "desc"]).optional(),
}).transform(({ team, project, p, ...rest }) => { const all: Record<string, string> = { ...(team ? { Team: team } : {}), ...(project ? { Project: project } : {}), ...p }; return { ...rest, ...(Object.keys(all).length ? { p: all } : {}) }; });
type ListSearch = z.infer<typeof listSearch>;

export function TicketList({ search, bulk }: { search: ListSearch; bulk: (picked: Ticket[], clear: () => void) => React.ReactNode }) {
  const navigate = useNavigate({ from: "/" });
  const set = (patch: Partial<ListSearch>) => void navigate({ search: (p: ListSearch) => ({ ...p, ...patch }), replace: true });
  const { data, error, isPending, refetch } = useQuery(runsQuery);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  if (isPending) return <div aria-busy="true" aria-label="Loading local runs" className="grid gap-3">{Array.from({ length: 7 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-chip" />)}</div>;
  if (error) return <EmptyState title="Could not read the local runs" action={<Button variant="primary" onClick={() => void refetch()}>Try again</Button>}>{error.message} The runs are read from ~/.runit/tickets/. Check that the panel server is running, then try again.</EmptyState>;

  const tab: Tab = search.tab ?? "all", filters = { journey: search.journey, env: search.env, q: search.q, p: search.p };
  const inFilters = matching(data.keys, filters);
  const counts = { all: inFilters.length, fail: 0, unverified: 0, pass: 0 };
  for (const t of inFilters) { const c = classify(t); if (c !== "none") counts[c]++; }
  const shown = sorted(inFilters.filter((t) => tab === "all" || classify(t) === tab), { sort: search.sort ?? "last", dir: search.dir ?? DEFAULT_DIR[search.sort ?? "last"] });
  const narrowed = tab !== "all" || !!(search.journey || search.env || search.q || (search.p && Object.keys(search.p).length));
  const options = { journey: distinct(data.keys, (r) => r.env.journeyName), env: distinct(data.keys, (r) => r.env.host), params: paramOptions(data.keys) };
  const pickedTickets = shown.filter((t) => picked.has(t.key));
  const sortBy = (col: "ticket" | "last") => { const cur = search.sort ?? "last", dir = search.dir ?? DEFAULT_DIR[cur]; const next = cur === col ? (dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[col]; set({ sort: col === "last" && next === "desc" ? undefined : col, dir: next === DEFAULT_DIR[col] ? undefined : next }); };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><Text as="h2" tone="title">Tickets</Text><div className="flex items-center gap-3"><Link to="/play" className={buttonClass()} title="Run the play skill on a ticket, step by step (a dry run)">Play</Link><Button variant="primary" title="Bring a ticket's runs onto this machine from a link" onClick={() => setImporting(true)}>Import</Button></div></div>
      <AgentDialog open={importing} onClose={() => setImporting(false)} title="Import runs" label="Import" askLink request={(link) => (/^https:\/\/\S+$/.test(link) ? { type: "import", params: { link } } : null)}
        description="Paste the link to the ticket's runs. An agent on this machine fetches the run files with the tools you already allow. runit then brings in the verdicts, criteria and clip names, and links the clips and screenshots to where they are held." />
      <FilterBar tab={tab} counts={counts} onTab={(t) => set({ tab: t === "all" ? undefined : t })} filters={filters} options={options} onFilter={(k, v) => set({ [k]: v })} onParam={(label, v) => { const { [label]: _drop, ...rest } = search.p ?? {}; set({ p: v ? { ...rest, [label]: v } : Object.keys(rest).length ? rest : undefined }); }}
        selection={pickedTickets.length > 0 ? <><Text tone="muted">{pickedTickets.length} selected</Text>{bulk(pickedTickets, () => setPicked(new Set()))}<Button variant="text" onClick={() => setPicked(new Set())}>Clear selection</Button></> : undefined}
        onClear={narrowed ? () => set({ tab: undefined, journey: undefined, p: undefined, env: undefined, q: undefined }) : undefined} />
      {shown.length
        ? <TicketTable tickets={shown} sort={{ sort: search.sort ?? "last", dir: search.dir ?? DEFAULT_DIR[search.sort ?? "last"] }} onSort={sortBy} picked={picked}
            onPick={(keys, on) => setPicked((p) => { const n = new Set(p); for (const k of keys) on ? n.add(k) : n.delete(k); return n; })} />
        : <EmptyState title="No tickets match" action={narrowed ? <Button onClick={() => set({ tab: undefined, journey: undefined, p: undefined, env: undefined, q: undefined })}>Clear filters</Button> : undefined}>{narrowed ? "Try another tab or clear the filters." : "There are no runs in ~/.runit/tickets yet. They appear here as soon as the agent records one."}</EmptyState>}
    </div>
  );
}
