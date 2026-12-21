import { Link } from "@tanstack/react-router";
import { when } from "../../lib/format";
import { current, journeyName, lastRun, remoteOf, runsOf, sum, worst, type Sort, type Ticket } from "../../lib/runs";
import { plural } from "../../lib/format";
import { Checkbox } from "../atoms/Checkbox";
import { StatusGlyph } from "../atoms/StatusGlyph";
import { Text } from "../atoms/Text";
import { LinkIcons } from "../molecules/LinkIcons";
import { PublishState } from "../molecules/PublishState";
import { Results } from "../molecules/Results";
import { Stack } from "../molecules/Stack";

const TH = "px-3 py-2 text-left text-xs font-medium text-mute whitespace-nowrap";
const TD = "px-3 py-3 align-top";

// The list of tickets: pick rows (for bulk actions), open one, sort by ticket or last run. Narrow screens hide the secondary columns.
export function TicketTable({ tickets, sort, onSort, picked, onPick }: { tickets: Ticket[]; sort: Sort; onSort: (c: Sort["sort"]) => void; picked: Set<string>; onPick: (keys: string[], on: boolean) => void }) {
  const th = (col: Sort["sort"], label: string, hide?: boolean) => (
    <th scope="col" className={`${TH} ${hide ? "hidden lg:table-cell" : ""}`} aria-sort={sort.sort === col ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="cursor-pointer font-medium hover:text-ink" onClick={() => onSort(col)}>{label}{sort.sort === col ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}</button>
    </th>
  );
  const all = tickets.length > 0 && tickets.every((t) => picked.has(t.key)), some = tickets.some((t) => picked.has(t.key));
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <table className="w-full border-collapse">
        <thead className="border-b border-line"><tr>
          <th scope="col" className="w-10 pl-3"><Checkbox label="Select all listed tickets" checked={all ? true : some ? "indeterminate" : false} onChange={(on) => onPick(tickets.map((t) => t.key), on)} /></th>
          {th("ticket", "Ticket")}<th scope="col" className={TH}>Results</th><th scope="col" className={`${TH} hidden lg:table-cell`}>Runs</th><th scope="col" className={`${TH} hidden lg:table-cell`}>Journeys</th>
          <th scope="col" className={`${TH} hidden xl:table-cell`}>Cassette</th><th scope="col" className={`${TH} hidden xl:table-cell`}>Environment</th>{th("last", "Last run", true)}<th scope="col" className={`${TH} hidden xl:table-cell`}>Published</th><th scope="col" className={TH}>Providers</th>
        </tr></thead>
        <tbody className="divide-y divide-line">
          {tickets.map((t) => {
            const r0 = t.runs[0], last = lastRun(t), runs = runsOf(t);
            return (
              <tr key={t.key} className="hover:bg-hover focus-within:bg-hover">
                <td className={`${TD} w-10 pr-0`}><div className="mt-1"><Checkbox label={`Select ${t.key}`} checked={picked.has(t.key)} onChange={(on) => onPick([t.key], on)} /></div></td>
                <td className={TD}>
                  <div className="grid min-w-70 max-w-lg grid-cols-[16px_minmax(0,1fr)] gap-x-3 gap-y-1">
                    <span className="mt-0.5"><StatusGlyph status={t.runs.length ? worst(sum(current(t))) : "NOT_RUN"} /></span>
                    <Link to="/$key" params={{ key: t.key }} className="font-medium text-ink">{t.key}</Link>
                    <Text tone="muted" className="col-start-2 line-clamp-2">{r0?.ticket?.title ?? (t.error ? `Could not read this folder: ${t.error}` : "No run file in this folder")}</Text>
                  </div>
                </td>
                <td className={TD}><Results counts={sum(current(t))} /></td>
                <td className={`${TD} hidden whitespace-nowrap tabular-nums lg:table-cell`}>{t.runs.length ? plural(runs.length, "run") : ""}</td>
                <td className={`${TD} hidden lg:table-cell`}><Stack values={t.runs.map(journeyName)} /></td>
                <td className={`${TD} hidden xl:table-cell`}><Stack values={t.runs.map((r) => r.env.cassette)} /></td>
                <td className={`${TD} hidden xl:table-cell`}><Stack values={t.runs.map((r) => r.env.host)} show={(h) => h.split(".")[0] ?? h} /></td>
                <td className={`${TD} hidden whitespace-nowrap text-mute lg:table-cell`}>{last ? when(last, { dateStyle: "medium" }) : ""}</td>
                <td className={`${TD} hidden xl:table-cell`}><PublishState runs={runs[0] ?? []} /></td>
                <td className={`${TD} whitespace-nowrap`}><LinkIcons ticket={r0?.ticket} remote={remoteOf(t)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
