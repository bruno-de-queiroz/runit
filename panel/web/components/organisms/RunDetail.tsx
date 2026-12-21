import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { plural, when } from "../../lib/format";
import { byStart, remoteOf, runsOf, sum, type Ticket } from "../../lib/runs";
import { Select } from "../atoms/Select";
import { Text } from "../atoms/Text";
import { EmptyState } from "../molecules/EmptyState";
import { Facts } from "../molecules/Facts";
import { JourneyTabs, TakeSelect } from "../molecules/JourneyTabs";
import { LinkIcons } from "../molecules/LinkIcons";
import { ProgressBar } from "../molecules/ProgressBar";
import { PublishState } from "../molecules/PublishState";
import { Results } from "../molecules/Results";
import { ClipPlayer } from "./ClipPlayer";
import { CriteriaPanel } from "./CriteriaPanel";
import { RunActions } from "./RunActions";
import { SideRail } from "./SideRail";

// One ticket: pick a run (what the teams did together), pick a journey, then the clip with its checks and the criteria beside it.
export function RunDetail({ ticket, runId, local }: { ticket: Ticket; runId?: string; local?: boolean }) {
  const navigate = useNavigate();
  const run = ticket.runs.find((x) => x.id === runId) ?? ticket.runs.filter((x) => x.group === ticket.runs[0]?.group).sort(byStart)[0];
  const remote = remoteOf(ticket);
  if (!run) return <EmptyState title={ticket.error ? "This folder could not be read" : "No run file here yet"} action={<LinkIcons ticket={null} remote={remote} />}>{ticket.error ?? "There is no run file in this folder, so there are no verdicts to show. Clips and the report may still be held remotely."}</EmptyState>;

  const runs = runsOf(ticket), inRun = ticket.runs.filter((x) => x.group === run.group).sort(byStart);
  const go = (id: string) => !local && void navigate({ to: "/$key/$run", params: { key: ticket.key, run: id } });
  const label = (g: typeof runs[number], i: number) => [`${when(g.map((x) => x.startedAt).filter(Boolean).sort().at(-1))}`, plural(g.length, "journey", "journeys"), i === 0 && "latest"].filter(Boolean).join(" · ");
  return (
    <div className="grid gap-5">
      <div className="grid gap-5 px-6 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Text as="h2" tone="title" className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]"><span className="mr-3 font-mono text-mute">{run.ticket?.key ?? ticket.key}</span>{run.ticket?.title}</Text>
        <div className="flex flex-wrap items-center gap-3">
          {runs.length > 1 && <div className="w-80 max-w-full"><Select label="Run" value={runs.find((g) => g[0]?.group === run.group)?.[0]?.id ?? run.id} options={runs.map((g, i) => ({ value: g[0]?.id ?? "", label: label(g, i) }))} onChange={go} /></div>}
          {!local && <PublishState runs={inRun} />}
          <LinkIcons ticket={run.ticket} remote={remote} />
          {!local && <RunActions ticket={ticket} run={run} inRun={inRun} />}
        </div>
      </div>
      {inRun.length > 1 && <JourneyTabs runs={inRun} run={run} onPick={go} />}
      </div>
      <SideRail label="Criteria and questions" top={<TakeSelect runs={inRun} run={run} onPick={go} />} main={
        <div className="grid gap-5 px-6 pb-6">
          <ClipPlayer key={run.id} run={run} below={<div className="flex items-center gap-3"><ProgressBar counts={run.counts} /><Results counts={sum([run])} /></div>} />
          <div className="-mt-5 border-t border-line pt-5"><Facts items={[["Journey", run.env.journeyName], ...run.env.params.map((p) => [p.label, p.value] as [string, ReactNode]), ["Environment", run.env.host], ["Mode", run.mode], ["Runner", run.runner], ["Started", when(run.startedAt)], ["Run id", <span key="r" className="font-mono">{run.runId}</span>], ...(local ? [] : [["Local folder", <span key="l" className="font-mono">{ticket.localPath}</span>] as [string, ReactNode]])]} /></div>
        </div>
      }>
        <CriteriaPanel key={run.id} run={run} inRun={inRun} />
      </SideRail>
    </div>
  );
}
