import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { plural, when } from "../../lib/format";
import { byStart, journeyName, ORDER, remoteOf, runsOf, sum, type Ticket } from "../../lib/runs";
import { Button } from "../atoms/Button";
import { Select } from "../atoms/Select";
import { Text } from "../atoms/Text";
import { LABEL, TONE } from "../atoms/StatusGlyph";
import { EmptyState } from "../molecules/EmptyState";
import { Facts } from "../molecules/Facts";
import { JourneyTabs, TakeSelect } from "../molecules/JourneyTabs";
import { LinkIcons } from "../molecules/LinkIcons";
import { SegmentBar } from "../molecules/SegmentBar";
import { PublishState } from "../molecules/PublishState";
import { Results } from "../molecules/Results";
import { ClipPlayer } from "./ClipPlayer";
import { DeleteDialog } from "./DeleteDialog";
import { CriteriaPanel } from "./CriteriaPanel";
import { RunActions } from "./RunActions";
import { SideRail } from "./SideRail";

// One ticket: pick a run (what the journeys did together), pick a journey, then the clip with its checks and the criteria beside it.
export function RunDetail({ ticket, runId, local }: { ticket: Ticket; runId?: string; local?: boolean }) {
  const navigate = useNavigate();
  const [clearing, setClearing] = useState(false);
  const picked = runId ? ticket.runs.find((x) => x.id === runId || x.runId === runId) : undefined; // the page's own ids, or the run's id as its files name it
  const run = picked ?? (runId ? undefined : ticket.runs.filter((x) => x.group === ticket.runs[0]?.group).sort(byStart)[0]);
  const remote = remoteOf(ticket);
  if (!run) {
    const title = runId ? `${ticket.key} has no run ${runId}` : ticket.error ? `${ticket.key}: this folder could not be read` : `${ticket.key}: no run file here yet`;
    const why = runId ? "That run is not on this machine. It may have been deleted or the link is old." : ticket.error ?? "There is no run file in this folder, so there are no verdicts to show. Clips and the report may still be held remotely.";
    return (
      <EmptyState title={title} action={<div className="flex flex-wrap items-center gap-3"><Link to="/" className="font-medium">Back to the tickets</Link>{runId && ticket.runs.length > 0 && <Link to="/$key" params={{ key: ticket.key }} className="font-medium">Open {ticket.key}</Link>}{!local && !runId && !!ticket.localPath && <Button variant="dangerQuiet" onClick={() => setClearing(true)}>Delete this folder</Button>}<LinkIcons ticket={null} remote={remote} /></div>}>
        {why}
        {!local && <DeleteDialog open={clearing} onClose={() => setClearing(false)} tickets={[ticket]} onDone={() => void navigate({ to: "/" })} />}
      </EmptyState>
    );
  }

  const runs = runsOf(ticket), inRun = ticket.runs.filter((x) => x.group === run.group).sort(byStart);
  const head = (g: Ticket["runs"]) => [...g].sort(byStart)[0]?.id ?? ""; // a session opens on its first journey, as the ticket does
  const go = (id: string) => !local && void navigate({ to: "/$key/$run", params: { key: ticket.key, run: id } });
  const label = (g: typeof runs[number], i: number) => [`${when(g.map((x) => x.startedAt).filter(Boolean).sort().at(-1))}`, plural(g.length, "journey", "journeys"), i === 0 && "latest"].filter(Boolean).join(" · ");
  return (
    <div className="grid gap-5">
      <div className="grid gap-5 px-6 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Text as="h2" tone="title" className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]"><span className="mr-3 font-mono text-mute">{run.ticket?.key ?? ticket.key}</span>{run.ticket?.title}</Text>
        <div className="flex flex-wrap items-center gap-3">
          {runs.length > 1 && <div className="w-96 max-w-full"><Select label="Run" value={head(runs.find((g) => g[0]?.group === run.group) ?? []) || run.id} options={runs.map((g, i) => ({ value: head(g), label: label(g, i) }))} onChange={go} /></div>}
          {!local && <PublishState runs={inRun} />}
          <LinkIcons ticket={run.ticket} remote={remote} />
          {!local && <RunActions ticket={ticket} run={run} inRun={inRun} />}
        </div>
      </div>
      {inRun.length > 1 && <JourneyTabs runs={inRun} run={run} onPick={go} />}
      </div>
      <SideRail label="Criteria and questions" top={<TakeSelect runs={inRun} run={run} onPick={go} />} main={
        <div className="grid gap-5 px-6 pb-6">
          <ClipPlayer key={run.id} run={run} below={<div className="flex items-center gap-3"><SegmentBar className="min-w-24 flex-1" parts={ORDER.filter((s) => run.counts[s]).map((s) => ({ key: s, size: run.counts[s] ?? 0, tone: TONE[s], label: `${run.counts[s]} ${LABEL[s]}` }))} /><Results counts={sum([run])} /></div>} />
          <div className="-mt-5 border-t border-line pt-5"><Facts items={[["Journey", run.env.journeyName], ...run.env.params.map((p) => [p.label, p.value] as [string, ReactNode]), ["Environment", run.env.host], ["Mode", run.mode], ["Runner", run.runner], ["Started", when(run.startedAt)], ["Run id", <span key="r" className="font-mono">{run.runId}</span>], ...(local ? [] : [["Local folder", <span key="l" className="font-mono">{ticket.localPath}</span>] as [string, ReactNode]])]} /></div>
        </div>
      }>
        <CriteriaPanel key={run.id} run={run} inRun={inRun} earlier={ticket.runs.filter((x) => x.current && Number(x.group) > Number(run.group) && !inRun.some((y) => journeyName(y) === journeyName(x)))} onOpen={go} />
      </SideRail>
    </div>
  );
}
