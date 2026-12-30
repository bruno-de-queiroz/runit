import { useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { when, plural } from "../../lib/format";
import { current, journeyName, lastRun, remoteOf, runsOf, sum, worst, type Sort, type Ticket } from "../../lib/runs";
import { useStoredWidths } from "../../lib/stored";
import { cx } from "../../lib/cx";
import { Checkbox } from "../atoms/Checkbox";
import { StatusGlyph } from "../atoms/StatusGlyph";
import { Text } from "../atoms/Text";
import { Grip } from "../molecules/Grip";
import { LinkIcons } from "../molecules/LinkIcons";
import { PublishState } from "../molecules/PublishState";
import { Results } from "../molecules/Results";
import { Stack } from "../molecules/Stack";

const MAX_WIDTH = 640;
// One ticket's row, worked out once for its cells.
type Row = { t: Ticket; runs: Ticket["runs"][] };
// Each column: its header, declared width (px), the narrowest a user may drag to, the container width from which it is shown (`from` on its cells,
// `col` on its <col>: written out in full so the styles are generated), and its cell. Ticket takes what is left until the user sizes it.
// Ticket and Results are always shown; the rest drop out, least important first, as the table gets narrower.
const COLS: { id: string; label: string; def?: number; min: number; from: string; col?: string; sort?: Sort["sort"]; td?: string; cell: (r: Row) => ReactNode }[] = [
  { id: "ticket", label: "Ticket", min: 200, from: "", sort: "ticket", cell: ({ t }) => (
    <div className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 gap-y-1">
      <span className="mt-0.5"><StatusGlyph status={t.runs.length ? worst(sum(current(t))) : "NOT_RUN"} /></span>
      <Link to="/$key" params={{ key: t.key }} className="truncate font-medium text-ink">{t.key}</Link>
      <Text tone="muted" className="col-start-2 line-clamp-2">{t.runs[0]?.ticket?.title ?? (t.error ? `Could not read this folder: ${t.error}` : "No run file in this folder")}</Text>
    </div>
  ) },
  { id: "results", label: "Results", def: 130, min: 100, from: "", cell: ({ t }) => <Results counts={sum(current(t))} /> },
  { id: "last", label: "Last run", def: 120, min: 90, from: "@2xl:table-cell", col: "hidden @2xl:table-column", sort: "last", td: "truncate whitespace-nowrap text-mute", cell: ({ t }) => { const last = lastRun(t); return last ? when(last, { dateStyle: "medium" }) : ""; } },
  { id: "runs", label: "Runs", def: 80, min: 60, from: "@4xl:table-cell", col: "hidden @4xl:table-column", td: "truncate whitespace-nowrap tabular-nums", cell: ({ t, runs }) => (t.runs.length ? plural(runs.length, "run") : "") },
  { id: "journeys", label: "Journeys", def: 150, min: 90, from: "@4xl:table-cell", col: "hidden @4xl:table-column", cell: ({ t }) => <Stack values={t.runs.map(journeyName)} /> },
  { id: "cassette", label: "Cassette", def: 140, min: 80, from: "@7xl:table-cell", col: "hidden @7xl:table-column", cell: ({ t }) => <Stack values={t.runs.map((r) => r.env.cassette)} /> },
  { id: "env", label: "Environment", def: 140, min: 80, from: "@7xl:table-cell", col: "hidden @7xl:table-column", cell: ({ t }) => <Stack values={t.runs.map((r) => r.env.name ?? r.env.host)} /> },
  { id: "published", label: "Published", def: 130, min: 90, from: "@7xl:table-cell", col: "hidden @7xl:table-column", cell: ({ runs }) => <PublishState runs={runs[0] ?? []} /> },
  { id: "links", label: "Links", def: 100, min: 70, from: "@lg:table-cell", col: "hidden @lg:table-column", td: "whitespace-nowrap", cell: ({ t }) => <LinkIcons ticket={t.runs[0]?.ticket} remote={remoteOf(t)} /> },
];
const TH = "relative px-3 py-2 text-left text-xs font-medium text-mute whitespace-nowrap overflow-hidden text-ellipsis";
const TD = "px-3 py-3 align-top overflow-hidden";
const hide = (from: string) => (from ? `hidden ${from}` : "");

// The list of tickets: pick rows (for bulk actions), open one, sort by ticket or last run. Fixed layout: widths are declared (and resizable, remembered), long text ends in an ellipsis, and the secondary columns drop out as the table narrows.
export function TicketTable({ tickets, sort, onSort, picked, onPick }: { tickets: Ticket[]; sort: Sort; onSort: (c: Sort["sort"]) => void; picked: Set<string>; onPick: (keys: string[], on: boolean) => void }) {
  const [widths, setWidth] = useStoredWidths("runit.tickets.cols");
  const ticketTh = useRef<HTMLTableCellElement>(null);
  const size = (c: (typeof COLS)[number]) => widths[c.id] ?? c.def;
  const all = tickets.length > 0 && tickets.every((t) => picked.has(t.key)), some = tickets.some((t) => picked.has(t.key));
  return (
    <div className="@container overflow-hidden rounded-lg border border-line bg-surface [scrollbar-gutter:stable]">
      <table className="w-full table-fixed border-collapse">
        <colgroup><col style={{ width: 40 }} />{COLS.map((c) => <col key={c.id} className={c.col} style={size(c) ? { width: size(c) } : undefined} />)}</colgroup>
        <thead className="border-b border-line"><tr>
          <th scope="col" className="pl-3"><Checkbox label="Select all listed tickets" checked={all ? true : some ? "indeterminate" : false} onChange={(on) => onPick(tickets.map((t) => t.key), on)} /></th>
          {COLS.map((c) => (
            <th key={c.id} ref={c.id === "ticket" ? ticketTh : undefined} scope="col" className={cx(TH, hide(c.from))} aria-sort={c.sort && sort.sort === c.sort ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
              {c.sort
                ? <button type="button" className="max-w-full cursor-pointer truncate font-medium hover:text-ink" onClick={() => onSort(c.sort!)}>{c.label}<span aria-hidden className="inline-block w-3">{sort.sort === c.sort ? (sort.dir === "asc" ? "↑" : "↓") : ""}</span></button>
                : <span title={c.label}>{c.label}</span>}
              <Grip axis="x" grow="right" label={`Resize the ${c.label} column`} value={size(c) ?? ticketTh.current?.offsetWidth ?? 320} min={c.min} max={MAX_WIDTH} onChange={(n) => setWidth(c.id, n)} onReset={() => setWidth(c.id, null)} className="absolute inset-y-1 right-0 w-1.5" />
            </th>
          ))}
        </tr></thead>
        <tbody className="divide-y divide-line">
          {tickets.map((t) => {
            const row: Row = { t, runs: runsOf(t) };
            return (
              <tr key={t.key} className="hover:bg-hover focus-within:bg-hover">
                <td className="pl-3 pt-3.5 align-top"><Checkbox label={`Select ${t.key}`} checked={picked.has(t.key)} onChange={(on) => onPick([t.key], on)} /></td>
                {COLS.map((c) => <td key={c.id} className={cx(TD, c.td, hide(c.from))}>{c.cell(row)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
