import { useEffect, useRef, useState } from "react";
import { when } from "../../lib/format";
import { journeyName, journeyOf, paramsLine, worst, type Run } from "../../lib/runs";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Mark } from "../atoms/Mark";
import { StatusGlyph } from "../atoms/StatusGlyph";
import { Text } from "../atoms/Text";
import { Criterion } from "../molecules/Criterion";
import { Screenshots } from "../molecules/Screenshots";
import { Section } from "../molecules/Section";

const SEVERITY: Record<string, string> = { blocker: "Blocker", "likely-bug": "Likely bug", question: "Question", FYI: "FYI" };

// The side of the detail page: the criteria (grouped by journey when the run has journeys), the open questions, and any screenshot that belongs to neither.
export function CriteriaPanel({ run, inRun, earlier = [], onOpen }: { run: Run; inRun: Run[]; earlier?: Run[]; onOpen?: (id: string) => void }) {
  // A journey gets a block when this run or a run of its session covers it; ids that only an older session knew are not shown as blocks.
  const shown = run.acs.filter((a) => !a.na || inRun.some((x) => x.env.journey === journeyOf(a)));
  const own = run.env.journey, grouped = !!own && new Set(shown.map((a) => journeyOf(a) ?? "?")).size > 1; // one journey needs no heading
  const used = new Set([...run.acs.flatMap((a) => a.shots), ...run.questions.map((q) => q.screenshot)]);
  const other = Object.keys(run.shots).filter((n) => !used.has(n));
  const names = grouped ? [...new Set(shown.map((a) => journeyOf(a) ?? "?"))] : [];
  // The blocks keep their order; the one for this team's journey is open and scrolled into view.
  const mineRef = useRef<HTMLDivElement>(null);
  // Room under the last block, so the team's journey can always reach the top of the panel. The scroll waits for that room to be drawn.
  const [room, setRoom] = useState(0), at = useRef(0);
  useEffect(() => {
    const el = mineRef.current, box = el?.closest<HTMLElement>("[data-rail-scroll]");
    if (!el || !box || !window.matchMedia("(min-width: 1024px)").matches) return; // below lg the rail does not scroll, so there is nothing to make room for
    const lead = 8; // where the panel's content starts, under its top row
    at.current = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - lead;
    const need = Math.max(0, at.current + box.clientHeight - (box.scrollHeight - room));
    if (need !== room) setRoom(need);
    else box.scrollTop = at.current; // only the panel scrolls, never the page
  }, [room]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6">
      <Section title="Criteria" count={run.acs.filter((a) => !a.na).length}>
        {!run.acs.length ? <Text tone="muted">No criteria in this run.</Text>
          : !grouped ? <div className="grid gap-1">{shown.map((a) => <Criterion key={a.id} run={run} ac={a} />)}</div>
          : names.map((n) => {
            const list = run.acs.filter((a) => (journeyOf(a) ?? "?") === n), mine = n === own, of = inRun.filter((x) => x.env.journey === n), name = of.find((x) => x.env.journeyName)?.env.journeyName, teams = [...new Set(of.map(paramsLine))].join(", ");
            return (
              <div key={n} ref={mine ? mineRef : undefined} className="scroll-mt-2"><Collapsible defaultOpen={mine}>
                <CollapsibleTrigger className="flex w-full cursor-pointer items-baseline gap-2 border-b border-line py-2 text-left font-medium"><span className="min-w-0 truncate" title={name}>{name ?? `Journey ${n}`}</span>{name && <Text as="span" tone="small" className="font-mono font-normal">{n}</Text>}<Text as="span" tone="small" className="min-w-0 truncate font-normal">{mine ? (name ? teams : "") : `not applicable to this journey${!name && teams ? ` · ${teams}` : ""}`}</Text><Text as="span" tone="small" className="ml-auto tabular-nums">{list.length}</Text></CollapsibleTrigger>
                <CollapsiblePanel className="grid gap-1 pt-1">{list.map((a) => <Criterion key={a.id} run={run} ac={a} />)}</CollapsiblePanel>
              </Collapsible></div>
            );
          })}
      </Section>
      {earlier.length > 0 && (
        <Section title="Still current from earlier sessions" count={earlier.length}>
          <div className="grid gap-1">{earlier.map((x) => (
            <button key={x.id} type="button" onClick={() => onOpen?.(x.id)} className="flex w-full cursor-pointer items-center gap-2 rounded-md py-1.5 text-left hover:bg-hover">
              <StatusGlyph status={worst(x.counts)} /><span className="min-w-0 truncate font-medium">{journeyName(x)}</span><Text as="span" tone="small" className="ml-auto flex-none">{when(x.startedAt, { dateStyle: "medium" })}</Text>
            </button>
          ))}</div>
        </Section>
      )}
      <Section title="Questions" count={run.questions.length || undefined}>
        {run.questions.length ? run.questions.map((q, i) => (
          <div key={i} className="grid grid-cols-[16px_minmax(0,1fr)] gap-2"><span className="mt-0.5"><Mark kind={q.severity === "blocker" ? "fail" : q.severity === "likely-bug" ? "error" : "question"} /></span>
            <div className="grid gap-1.5"><Text tone="small">{SEVERITY[q.severity ?? ""] ?? q.severity}{q.ac ? ` · ${q.ac}` : ""}</Text><Text>{q.text}</Text><Screenshots run={run} names={[q.screenshot]} /></div></div>
        )) : <Text tone="muted">The agent raised no open questions for this run.</Text>}
      </Section>
      {other.length > 0 && <Section title="Other screenshots" count={other.length}><Screenshots run={run} names={other} /></Section>}
      {room > 0 && <div aria-hidden="true" style={{ height: room }} />}
    </div>
  );
}
