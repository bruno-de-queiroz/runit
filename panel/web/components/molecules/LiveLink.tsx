import { useQuery } from "@tanstack/react-query";
import { activeQuery } from "../../lib/queries";
import { minsSince, when } from "../../lib/format";
import { STEPS } from "../../lib/types";
import { Pill } from "../atoms/Pill";

// Shown in the header only while a run is being tested; goes to the In progress page.
export function LiveLink() {
  const { data: a } = useQuery(activeQuery);
  if (!a) return null;
  const phase = STEPS.find((s) => s.id === a.phase)?.label.toLowerCase() ?? a.phase;
  return (
    <Pill tone="chip" live to="/running" title={`Run ${a.runId ?? ""} started ${when(a.startedAt)}. Click for details.`}>
      <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-pass" />{`Running ${a.key}${a.team ? ` · ${a.team}` : ""} · ${phase} · ${minsSince(a.startedAt)} min`}
    </Pill>
  );
}
