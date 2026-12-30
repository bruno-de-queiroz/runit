import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button, ButtonLink } from "../atoms/Button";
import { Text } from "../atoms/Text";
import { cx } from "../../lib/cx";
import { EmptyState } from "../molecules/EmptyState";
import { FilterBar } from "../molecules/FilterBar";
import { TicketTable } from "./TicketTable";
import { AgentDialog } from "./AgentDialog";
import { classify, DEFAULT_DIR, distinct, matching, paramOptions, sorted, sortOf, type Filters, type ListSearch, type Tab, type Ticket } from "../../lib/runs";
import { runsQuery } from "../../lib/queries";

// Every filter and the tab back to their defaults (the order stays).
const CLEARED: Partial<ListSearch> = { tab: undefined, journey: undefined, cassette: undefined, p: undefined, env: undefined, q: undefined };

// The list of tickets with its tabs, filters and order, all kept in the URL (lib/runs.ts listSearch).
export function TicketList({ search, bulk }: { search: ListSearch; bulk: (picked: Ticket[], clear: () => void) => React.ReactNode }) {
  const navigate = useNavigate({ from: "/" });
  const set = (patch: Partial<ListSearch>) => void navigate({ search: (p: ListSearch) => ({ ...p, ...patch }), replace: true });
  const { data, error, isPending, refetch } = useQuery(runsQuery);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  if (isPending) return <div aria-busy="true" aria-label="Loading local runs" className="grid gap-3">{Array.from({ length: 7 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-chip" />)}</div>;
  if (error) return <EmptyState title="Could not read the local runs" action={<Button variant="primary" onClick={() => void refetch()}>Try again</Button>}>{error.message} The runs are read from ~/.runit/tickets/. Check that the panel server is running, then try again.</EmptyState>;

  const tab: Tab = search.tab ?? "all", filters: Filters = { journey: search.journey, cassette: search.cassette, env: search.env, q: search.q, p: search.p }, order = sortOf(search);
  const inFilters = matching(data.keys, filters);
  const counts = { all: inFilters.length, fail: 0, unverified: 0, pass: 0 };
  for (const t of inFilters) { const c = classify(t); if (c !== "none") counts[c]++; }
  const shown = sorted(inFilters.filter((t) => tab === "all" || classify(t) === tab), order);
  const narrowed = tab !== "all" || !!(search.journey || search.cassette || search.env || search.q || (search.p && Object.keys(search.p).length));
  const options = { journey: distinct(data.keys, (r) => r.env.journeyName), cassette: distinct(data.keys, (r) => r.env.cassette), env: distinct(data.keys, (r) => r.env.host), params: paramOptions(data.keys) };
  const pickedTickets = shown.filter((t) => picked.has(t.key));
  const sortBy = (col: typeof order.sort) => { const next = order.sort === col ? (order.dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[col]; set({ sort: col === "last" && next === "desc" ? undefined : col, dir: next === DEFAULT_DIR[col] ? undefined : next }); };
  const clear = () => set(CLEARED);

  return (
    <div className="grid gap-4">
      {/* The picked rows' actions take the free space of the title row: they come and go without moving the filters or the table. */}
      <div className="flex flex-wrap items-center gap-3"><Text as="h2" tone="title">Tickets</Text>
        <div className={cx("flex flex-1 items-center gap-3", pickedTickets.length > 0 && "border-l border-line pl-3")}>{pickedTickets.length > 0 && <><Text tone="muted">{pickedTickets.length} selected</Text>{bulk(pickedTickets, () => setPicked(new Set()))}<Button variant="text" onClick={() => setPicked(new Set())}>Clear selection</Button></>}</div>
        <div className="flex items-center gap-3"><ButtonLink to="/play" title="Run the play skill on a ticket, step by step (a dry run)">Play</ButtonLink><Button variant="primary" title="Bring a ticket's runs onto this machine from a link" onClick={() => setImporting(true)}>Import</Button></div></div>
      <AgentDialog open={importing} onClose={() => setImporting(false)} title="Import runs" label="Import" askLink request={(link) => (/^https:\/\/\S+$/.test(link) ? { type: "import", params: { link } } : null)}
        description="Paste the link to the ticket's runs. An agent on this machine fetches the run files with the tools you already allow. runit then brings in the verdicts, criteria and clip names, and links the clips and screenshots to where they are held." />
      <FilterBar tab={tab} counts={counts} onTab={(t) => set({ tab: t === "all" ? undefined : t })} filters={filters} options={options} onFilter={(k, v) => set({ [k]: v })} onParam={(label, v) => { const { [label]: _drop, ...rest } = search.p ?? {}; set({ p: v ? { ...rest, [label]: v } : Object.keys(rest).length ? rest : undefined }); }}
        onClear={narrowed ? clear : undefined} />
      {shown.length
        ? <TicketTable tickets={shown} sort={order} onSort={sortBy} picked={picked}
            onPick={(keys, on) => setPicked((p) => { const n = new Set(p); for (const k of keys) on ? n.add(k) : n.delete(k); return n; })} />
        : <EmptyState title={narrowed ? "No tickets match" : "No runs yet"} action={narrowed ? <Button onClick={clear}>Clear filters</Button> : undefined}>{search.q ? `Nothing matches "${search.q}". Try a ticket key, a journey or a parameter value, or clear the filters.` : narrowed ? "Try another tab or clear the filters." : <>No runs yet. Start one from <Link to="/play" className="font-medium">Play</Link>, or bring one in with Import. A run appears here as soon as the agent records it.</>}</EmptyState>}
    </div>
  );
}
