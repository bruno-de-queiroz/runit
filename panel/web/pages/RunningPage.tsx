import { useQuery } from "@tanstack/react-query";
import { RunningPanel } from "../components/organisms/RunningPanel";
import { agentQuery, runsQuery } from "../lib/queries";
import { read } from "../lib/stored";
import { PlayPage } from "./PlayPage";

// "In progress" is one page. A run the dashboard started (a play task in the background agent) shows with its inputs: the questions, the criteria to
// confirm, Stop. A run started in a Claude Code session shows only what is happening in that session, as before.
export function RunningPage() {
  const { data } = useQuery(runsQuery);
  const { data: task, isPending } = useQuery(agentQuery);
  if (isPending) return null;
  // Only a run that is going on or waiting for the runner takes the page; a finished or failed one is history.
  const live = task?.state === "running" || (task?.state === "finished" && (task.answer?.status === "needs_input" || task.answer?.status === "needs_login"));
  if (task?.type === "play" && live && task.id !== read("runit.playDismissed")) return <PlayPage />;
  return <RunningPanel known={(key) => !!data?.keys.some((t) => t.key === key)} />;
}
