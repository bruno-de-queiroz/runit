import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { z } from "zod";
import { Active, AgentTask, CassetteMatch, Cassettes, Session, Settings } from "./types";
import { read, write } from "./stored";
import { loadRuns } from "./runs";

export const cassettesQuery = queryOptions({ queryKey: ["cassettes"], queryFn: async () => Cassettes.parse(await api("/api/cassettes")).cassettes, staleTime: 60_000 });
// The cassette that fits an environment (or the one the runner chose): what the play form asks for beyond the ticket, the environment and the journeys.
export const cassetteMatchQuery = (env: string, cassette: string) => queryOptions({
  queryKey: ["cassette-match", env, cassette], enabled: /^https?:\/\//.test(env) || !!cassette, staleTime: 60_000,
  queryFn: async () => CassetteMatch.parse(await api(`/api/cassettes/match?env=${encodeURIComponent(env)}${cassette ? `&cassette=${encodeURIComponent(cassette)}` : ""}`)),
});
export const settingsQuery = queryOptions({ queryKey: ["settings"], queryFn: async () => Settings.parse((await api<{ settings: unknown }>("/api/settings")).settings) });
// /api/active, polled once for both of its readers: the run being tested right now, and which runit is answering.
const ActiveReply = z.object({ active: Active, runit: z.object({ version: z.string(), pid: z.number() }) });
const activeReply = queryOptions({ queryKey: ["active"], refetchInterval: 5000, queryFn: async () => ActiveReply.parse(await api("/api/active")) });
export const activeQuery = queryOptions({ ...activeReply, select: (d) => d.active });
// Which runit is answering: when it is not the one that served this page, the page is out of date (the server was restarted or updated).
export const serverQuery = queryOptions({ ...activeReply, select: (d) => `${d.runit.version} ${d.runit.pid}` });

// The background agent's one task (the server keeps it): every second while it runs or has no answer yet, every few seconds otherwise, so a tab
// that was not the one to start, answer or stop a task still sees the new state (the tabs also tell each other at once, see agentChanged).
export const agentQuery = queryOptions({
  queryKey: ["agent"],
  queryFn: async () => AgentTask.nullable().parse((await api<{ task: unknown }>("/api/agent")).task),
  refetchInterval: (q) => (q.state.data && (q.state.data.state === "running" || !q.state.data.answer) ? 1000 : 5000),
  refetchIntervalInBackground: true, // a hidden tab must still see the agent stop, or it could never tell the runner (desktop notification)
});

// Tabs of the dashboard tell each other when a task was started or stopped, so none waits for its next poll.
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("runit-agent");
export const agentChanged = {
  announce: () => { try { channel?.postMessage("changed"); } catch { /* closed */ } },
  listen: (onChange: () => void) => { channel?.addEventListener("message", onChange); return () => channel?.removeEventListener("message", onChange); },
};

// The last agent task whose outcome the runner has seen (kept in this browser), so a finished task is reported once (shared by the browser's tabs: a tab hears the others through the storage event).
export const AGENT_SEEN_KEY = "runit.agentSeen";
export const agentSeenQuery = queryOptions({ queryKey: ["agentSeen"], staleTime: Infinity, queryFn: () => read(AGENT_SEEN_KEY) });
// The task an open dialog is following right now: the header leaves its outcome to that dialog.
export const agentWatchedQuery = queryOptions({ queryKey: ["agentWatched"], staleTime: Infinity, queryFn: (): string | null => null });
export const markAgentSeen = (qc: QueryClient, id: string) => { write(AGENT_SEEN_KEY, id); qc.setQueryData(agentSeenQuery.queryKey, id); };

// Brand marks for the places runs are held (a lookup the server ships); unknown providers get a neutral icon.
type Marks = { aliases: Record<string, string>; icons: Record<string, { body: string; width: number; height: number }> };
export const marksQuery = queryOptions({ queryKey: ["marks"], staleTime: Infinity, queryFn: async (): Promise<Marks> => (await fetch("/marks.json")).json() });

export const analyticsQuery = (key: string) => queryOptions({ queryKey: ["analytics", key], queryFn: async () => z.array(Session).parse((await api<{ sessions: unknown }>(`/api/analytics?key=${encodeURIComponent(key)}`)).sessions) });
export const runsQuery = queryOptions({ queryKey: ["runs"], queryFn: () => loadRuns() });

// The summaries of a ticket (<base-run-id>-summary.md in the local mirror), which the summary window shows and edits.
export type Summary = { base: string; text: string; modifiedTime: string };
export const summaryQuery = (key: string) => queryOptions({ queryKey: ["summary", key], queryFn: () => api<{ summaries: Summary[] }>(`/api/summary?key=${encodeURIComponent(key)}`) });
