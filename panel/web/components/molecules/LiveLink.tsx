import { useQuery } from "@tanstack/react-query";
import { activeQuery, agentQuery } from "../../lib/queries";
import { minsSince, when } from "../../lib/format";
import { STEPS } from "../../lib/types";
import { Pill } from "../atoms/Pill";

// Shown in the header only while a run that is not the dashboard's own play task is being tested; goes to the In progress page.
export function LiveLink() {
  const { data: a } = useQuery(activeQuery);
  const { data: t } = useQuery(agentQuery);
  // A run the dashboard's own agent is playing already has its "Playing" pill (which also says when it needs you): one pill, not two.
  const played = t?.type === "play" && t.key === a?.key && (t.state === "running" || t.answer?.status === "needs_input" || t.answer?.status === "needs_login");
  if (!a || played) return null;
  const phase = STEPS.find((s) => s.id === a.phase)?.label.toLowerCase() ?? a.phase;
  return (
    <Pill short tone="chip" live to="/running" title={`Run ${a.runId ?? ""} started ${when(a.startedAt)}. Click for details.`}>
      <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-pass" /><span className="truncate">{`Running ${a.key}${a.journey ? ` · ${a.journey}` : ""} · ${phase} · ${minsSince(a.startedAt)} min`}</span>
    </Pill>
  );
}
