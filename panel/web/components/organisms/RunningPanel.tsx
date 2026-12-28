import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { activeQuery } from "../../lib/queries";
import { STEPS } from "../../lib/types";
import { Text } from "../atoms/Text";
import { RunProgress } from "./RunProgress";
import { isStale, StaleRunNotice } from "./StaleRunNotice";

// "In progress": what is running, where it is, and what each phase does. It redraws on every poll of /api/active.
export function RunningPanel({ known }: { known: (key: string) => boolean }) {
  const { data: a, isPending } = useQuery(activeQuery);
  if (isPending) return null; // never flash "nothing is running" before the first answer
  const at = a ? STEPS.findIndex((s) => s.id === a.phase) : -1;
  return (
    <div className="mx-auto grid max-w-3xl gap-5 py-6">
      <Text as="h2" tone="title">{a ? "In progress" : "Nothing is running"}</Text>
      <Text tone="muted">{a ? (isStale(a, false) ? "This run stopped reporting a while ago." : "An agent is testing this ticket in the browser right now. The results appear in the ticket when the run ends; this page updates by itself.") : <>No run is active on this machine. Start one in a Claude Code session with <code className="font-mono">/runit:play &lt;KEY&gt;</code>, or start a dry run from the <Link to="/play" className="font-medium">Play page</Link>, and it shows up here.</>}</Text>
      {a && isStale(a, false) && <StaleRunNotice a={a} />}
      <RunProgress at={at} a={a} known={known} />
      {a && <Text tone="small">A run that stops reporting for two hours is treated as ended, so a crashed run does not stay here forever.</Text>}
    </div>
  );
}
