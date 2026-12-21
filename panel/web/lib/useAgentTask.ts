import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "./api";
import { agentQuery, agentWatchedQuery, markAgentSeen } from "./queries";
import { AgentTask } from "./types";

export type TaskRequest = { type: "import" | "restore" | "summary" | "write-summary"; params: Record<string, unknown> };

// Start one agent task, follow it once a second until it has an answer, stop it. The server keeps the task; this only reads it.
// A dialog follows one task by its id: the one it started, or one still running when it was opened (it is then followed to its end).
// An old finished task is never shown as if it were this dialog's own.
export function useAgentTask(open: boolean, onDone?: () => void) {
  const qc = useQueryClient();
  const [follow, setFollow] = useState<string | null>(null);
  const read = useQuery({ ...agentQuery, enabled: follow !== null || open });
  const running = read.data?.state === "running" ? read.data.id : null;
  // Only an open dialog picks up a running task; a closed one (still mounted) must not claim its outcome.
  useEffect(() => { if (open && running && follow === null) setFollow(running); }, [open, running, follow]);
  useEffect(() => { if (!open || !follow) return; qc.setQueryData(agentWatchedQuery.queryKey, follow); return () => { qc.setQueryData(agentWatchedQuery.queryKey, null); }; }, [open, follow]); // eslint-disable-line react-hooks/exhaustive-deps
  const start = useMutation({
    mutationFn: (req: TaskRequest) => api<{ task: unknown }>("/api/agent", { method: "POST", body: { ...req, confirm: true } }),
    onSuccess: (t) => { const task = AgentTask.parse(t.task); setFollow(task.id); qc.setQueryData(["agent"], task); },
  });
  const stop = useMutation({ mutationFn: (id: string) => api(`/api/agent/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["agent"] }) });
  const task = !start.isPending && read.data && read.data.id === follow ? read.data : null;
  const done = task?.state === "finished" && task.answer?.status === "done";
  // A dialog shows its own task's outcome, so the header does not report it again.
  useEffect(() => { if (open && task?.state === "finished" && task.answer) markAgentSeen(qc, task.id); }, [open, task?.id, task?.state, task?.answer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (done) onDone?.(); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  return { task, start, stop, error: start.error?.message ?? stop.error?.message ?? (read.error as Error | null)?.message, reset: () => { setFollow(null); start.reset(); stop.reset(); } };
}
