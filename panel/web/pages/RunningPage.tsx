import { useQuery } from "@tanstack/react-query";
import { Navigate } from "@tanstack/react-router";
import { RunningPanel } from "../components/organisms/RunningPanel";
import { isLive } from "../lib/agentOutcome";
import { agentQuery, runsQuery } from "../lib/queries";
import { usePlayDismissed } from "../lib/stored";

// "In progress": what a run started in a Claude Code session is doing. A run the dashboard started (a play task in the background agent) has its own
// page with its inputs (the questions, the criteria to confirm, Stop), so this one sends the runner there while that run is going on or waiting for them.
export function RunningPage() {
  const { data } = useQuery(runsQuery);
  const { data: task, isPending } = useQuery(agentQuery);
  const [dismissed] = usePlayDismissed();
  if (isPending) return null;
  if (task?.type === "play" && task.key && isLive(task) && task.id !== dismissed) return <Navigate to="/$key/play" params={{ key: task.key }} replace />;
  return <RunningPanel known={(key) => !!data?.keys.some((t) => t.key === key)} />;
}
