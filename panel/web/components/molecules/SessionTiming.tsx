import type { Session } from "../../lib/types";
import { plural, span, when } from "../../lib/format";
import { Text } from "../atoms/Text";

const LOOK: Record<string, { label: string; bar: string }> = {
  setup: { label: "Setting up", bar: "bg-mute" }, extract: { label: "Reading the ticket", bar: "bg-accent" },
  testing: { label: "Testing", bar: "bg-pass" }, publishing: { label: "Publishing", bar: "bg-warn" },
};

// One test session: when, how long, where the time went (one bar, one legend entry per phase) and, for a run the dashboard's agent made, how long it worked and waited.
export function SessionTiming({ s }: { s: Session }) {
  const phases = s.phases.filter((p) => p.ms > 0);
  return (
    <section className="grid gap-2 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Text tone="label">{when(s.startedAt)}</Text>
        <Text tone="muted">{span(s.totalMs)}{s.open ? " so far" : ""}{s.journeys.length ? ` · ${s.journeys.join(", ")}` : ""}</Text>
      </div>
      {phases.length > 0 && (
        <>
          <div role="img" aria-label={phases.map((p) => `${LOOK[p.phase]?.label ?? p.phase} ${span(p.ms)}`).join(", ")} className="flex h-2 overflow-hidden rounded-full bg-chip">
            {phases.map((p, i) => <i key={i} style={{ flex: p.ms }} className={LOOK[p.phase]?.bar ?? "bg-mute"} />)}
          </div>
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
            {phases.map((p, i) => <li key={i} className="flex items-center gap-1.5"><i aria-hidden className={`size-2 rounded-full ${LOOK[p.phase]?.bar ?? "bg-mute"}`} /><Text tone="small">{LOOK[p.phase]?.label ?? p.phase} {span(p.ms)}</Text></li>)}
          </ul>
        </>
      )}
      {s.turns > 0 && <Text tone="small">The agent worked {span(s.agentMs)} over {plural(s.turns, "turn")}{s.waitMs > 0 ? `, and waited ${span(s.waitMs)} for you` : ""}{s.costUsd !== undefined ? ` · $${s.costUsd.toFixed(2)}` : ""}.</Text>}
    </section>
  );
}
