import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { agentChanged, agentQuery } from "./queries";
import { AgentTask } from "./types";

export type TaskRequest = { type: "import" | "restore" | "summary" | "write-summary" | "play"; params: Record<string, unknown> };

// Start one agent task: the server answers with the task it started, which is put in the cache so every reader sees it at once.
export function useAgentStart(onStarted?: (task: AgentTask) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: TaskRequest) => api<{ task: unknown }>("/api/agent", { method: "POST", body: { ...req, confirm: true } }),
    onSuccess: (t) => { const task = AgentTask.parse(t.task); qc.setQueryData(["agent"], task); agentChanged.announce(); onStarted?.(task); },
  });
}

// Stop a task; the next read of the task shows how it ended.
export function useAgentStop(onStopped?: (id: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/agent/${id}`, { method: "DELETE" }),
    onSuccess: (_r, id) => { onStopped?.(id); agentChanged.announce(); void qc.invalidateQueries({ queryKey: agentQuery.queryKey }); },
  });
}
