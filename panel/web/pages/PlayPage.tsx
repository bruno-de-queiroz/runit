import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAgentStart, useAgentStop } from "../lib/agentActions";
import { activeQuery, agentQuery, agentWatchedQuery, markAgentSeen, runsQuery, settingsQuery } from "../lib/queries";
import { read, write } from "../lib/stored";
import { STEPS, type AgentTask } from "../lib/types";
import { Badge } from "../components/atoms/Badge";
import { Button } from "../components/atoms/Button";
import { Logo } from "../components/atoms/Logo";
import { Text } from "../components/atoms/Text";
import { CriteriaDecision } from "../components/molecules/CriteriaDecision";
import { Notice } from "../components/molecules/Notice";
import { Questions } from "../components/molecules/Questions";
import { PlayInputs, type PlayBase } from "../components/organisms/PlayInputs";
import { RunProgress } from "../components/organisms/RunProgress";

const DRY_STEPS = STEPS.map((s) => (s.id === "publishing" ? { ...s, text: "Skipped in a dry run: nothing is uploaded, posted or reassigned." } : s));

// The cassette the runner picked up front is in the URL (/KEY/play?cassette=name), like /runit:play --cassette name.
export const playSearch = z.object({ cassette: z.string().optional() });

// "Play": run the play skill as a dry run from here, step by step. It looks like "In progress" (the phases, the criteria and their verdicts as the agent reports them),
// and adds what a person has to do in it: start it, answer the agent's questions, confirm the criteria, log in, stop it. The server keeps the task, so a refresh returns to the same step.
export function PlayPage() {
  const { key: routeKey } = useParams({ strict: false }) as { key?: string };
  const navigate = useNavigate();
  const { cassette = "" } = useSearch({ strict: false }) as z.infer<typeof playSearch>;
  const pickCassette = (name: string) => void navigate({ to: ".", search: (p: Record<string, unknown>) => ({ ...p, cassette: name || undefined }), replace: true });
  const qc = useQueryClient();
  const { data: settings } = useQuery(settingsQuery);
  const { data: a } = useQuery(activeQuery);
  const { data: runs } = useQuery(runsQuery);
  const { data: t, isPending } = useQuery(agentQuery);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set()); // criteria the runner unticked at the checkpoint
  const start = useAgentStart();
  const stop = useAgentStop();
  // A finished run stays here until the runner says "again" (kept in this browser, so a refresh shows the result again).
  const [dismissed, setDismissed] = useState(() => read("runit.playDismissed"));
  const mine: AgentTask | null = t?.type === "play" && (!routeKey || t.key === routeKey) && t.id !== dismissed ? t : null;
  // Another tab said "again" for a run: this one lets it go too.
  useEffect(() => { const on = (e: StorageEvent) => { if (e.key === "runit.playDismissed") setDismissed(e.newValue); }; window.addEventListener("storage", on); return () => window.removeEventListener("storage", on); }, []);
  const again = (id: string) => { write("runit.playDismissed", id); setDismissed(id); stop.reset(); start.reset(); };
  const answer = mine?.state === "finished" ? mine.answer : null;
  // This page is showing the task: the header leaves it to us, and what was shown (a result, a failure) is not reported again. A question is not an outcome: it stays pending.
  useEffect(() => { if (!mine) return; qc.setQueryData(agentWatchedQuery.queryKey, mine.id); return () => { qc.setQueryData(agentWatchedQuery.queryKey, null); }; }, [mine?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (mine && answer && (answer.status === "done" || answer.status === "failed")) markAgentSeen(qc, mine.id); }, [mine?.id, answer?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setOff(new Set()); }, [mine?.id]);
  // Once the server has the task (a start that fails keeps the form and its error), the page takes the ticket's own address.
  useEffect(() => { if (!routeKey && mine?.key && mine.state === "running") void navigate({ to: "/$key/play", params: { key: mine.key }, search: true, replace: true }); }, [routeKey, mine?.key, mine?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const discard = useMutation({ mutationFn: () => api("/api/agent/marker", { method: "DELETE" }), onSuccess: () => void qc.invalidateQueries({ queryKey: ["active"] }) });
  if (isPending) return null;

  const key = routeKey ?? mine?.key;
  const base: PlayBase | null = mine?.inputs ?? null; // kept by the server with the task, so any tab can answer
  const go = (b: PlayBase, extra: Record<string, unknown> = {}) => start.mutate({ type: "play", params: { ...b, dryRun: true, ...extra } });
  // A marker nobody has touched for ten minutes while no task of this dashboard runs is an abandoned run (a restart dropped it): it can be discarded,
  // and a start for the same ticket replaces it.
  const stale = !!a && !mine && Date.now() - Date.parse(a.updatedAt ?? a.startedAt) > 10 * 60_000;
  const begin = (b: PlayBase) => go(b, stale && a?.key === b.key ? { restart: true } : {});
  // The next turn of the same run: the agent's session, the runner's answers, and when the run began (the marker the skill wrote).
  const resume = (answers: { id: string; answer: string }[]) => {
    if (!base || !answer?.session) return;
    const since = a?.key === base.key ? a.startedAt : mine?.startedAt;
    go(base, { session: answer.session, answers, ...(since ? { since } : {}) });
  };

  // Abandon a run that is waiting for the runner: a fresh run with the same inputs (the server clears this ticket's old marker).
  const over = () => { if (!mine) return; again(mine.id); if (base) go(base, { restart: true }); };
  const running = mine?.state === "running";
  const phaseAt = a ? STEPS.findIndex((s) => s.id === a.phase) : -1;
  const questionAt = answer?.status === "needs_input" && answer.step ? STEPS.findIndex((s) => s.id === answer.step) : -1;
  const at = answer?.status === "done" ? STEPS.length : questionAt >= 0 ? questionAt : phaseAt >= 0 ? phaseAt : running ? 0 : -1;
  const checkpoint = answer?.status === "needs_input" ? answer.questions?.find((q) => q.id === "run-criteria") : undefined;
  const known = (k: string) => !!runs?.keys.some((x) => x.key === k);
  const error = start.error?.message ?? stop.error?.message;

  const waiting = answer?.status === "needs_input" || answer?.status === "needs_login";
  const startOver = waiting ? <Button variant="text" disabled={start.isPending} onClick={over}>Start over</Button> : null;
  const picking = !!(checkpoint && a?.acs?.length);
  const toggle = (id: string, on: boolean) => setOff((o) => { const n = new Set(o); if (on) n.delete(id); else n.add(id); return n; });
  const full = (head: string, tail?: string) => [head.trim().replace(/\.+$/, ""), tail?.trim()].filter(Boolean).join(". ");

  let panel: React.ReactNode = null;
  if (running && mine) panel = <Notice tone="working" title="Working" detail={mine.events.at(-1) ?? ""} action={<Button variant="danger" disabled={stop.isPending} onClick={() => stop.mutate(mine.id)}>Stop</Button>}>
    {mine.events.length > 1 && <ol className="m-0 grid max-h-48 list-none gap-1 overflow-auto p-0 text-mute">{mine.events.slice(0, -1).map((e, i) => <li key={i}>{e}</li>)}</ol>}
  </Notice>;
  else if (mine && answer?.status === "done") panel = (
    <div className="grid gap-3">
      <Notice tone="ok" title="Dry run finished" detail={answer.message} action={<Button onClick={() => again(mine.id)}>Run it again</Button>} />
      {answer.played?.runs.map((r) => (
        <div key={r.runId} className="flex flex-wrap items-center gap-3">
          <Link to="/$key/$run" params={{ key: answer.played?.key ?? "", run: r.runId }} className="font-mono">{r.runId}</Link>{r.journey && <Text tone="muted">{r.journey}</Text>}
          {(["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"] as const).filter((s) => r.counts[s]).map((s) => <Badge key={s} status={s} count={r.counts[s]} />)}
        </div>
      ))}
    </div>
  );
  else if (mine && answer?.status === "needs_login") panel = (
    <Notice tone="wait" title="Needs a login" detail={full(answer.login?.how ?? "Press the button, sign in in the Chrome window that opens, and leave it open: the run goes on by itself once the app shows", answer.message)}
      action={<><Button variant="primary" disabled={start.isPending} onClick={() => resume([{ id: "signin", answer: "open the browser to sign in" }])}>Open the browser to sign in</Button>{startOver}</>} />
  );
  else if (mine && answer?.status === "needs_input" && picking && a?.acs) panel = (
    <Notice tone="wait" title="Run these criteria?" detail={answer.message}>
      <CriteriaDecision key={mine.id} acs={a.acs} off={off} busy={start.isPending}
        onRun={(text) => resume([{ id: "run-criteria", answer: text }])} onChange={(what) => resume([{ id: "run-criteria", answer: `Change them: ${what}` }])}>{startOver}</CriteriaDecision>
    </Notice>
  );
  else if (mine && answer?.status === "needs_input") panel = <Notice tone="wait" title={checkpoint ? "Run these criteria?" : "Needs your input"} detail={answer.message}><Questions key={mine.id} questions={answer.questions ?? []} onAnswer={resume}>{startOver}</Questions></Notice>;
  else if (mine && answer) panel = <Notice tone="bad" title="The run stopped" detail={answer.message} action={<Button onClick={() => again(mine.id)}>Start again</Button>} />;

  if (!mine) return (
    <div className="mx-auto grid max-w-3xl gap-5 py-6">
      <Logo size={96} />
      <Text as="h2" tone="title">Play{key ? ` ${key}` : ""}</Text>
      <Text tone="muted">Start a dry run of the play skill from here. The agent reads the ticket, lists the acceptance criteria for you to confirm, then tests each journey in a browser.</Text>
      {error && <Notice tone="bad" title="Could not do that" detail={error} />}
      {stale && a && <Notice tone="wait" title={`A run of ${a.key} was left unfinished`} detail="Nothing on this dashboard is running it any more, and it has not moved for a while. Discard it to start a new run." action={<Button variant="danger" disabled={discard.isPending} onClick={() => discard.mutate()}>Discard it</Button>} />}
      {discard.error && <Notice tone="bad" title="Could not discard it" detail={discard.error.message} />}
      <PlayInputs key={key ?? "new"} ticketKey={routeKey} settings={settings} busy={start.isPending} cassette={cassette} onCassette={pickCassette} onStart={begin} />
    </div>
  );
  return (
    <div className="mx-auto grid max-w-3xl gap-5 py-6">
      <Text as="h2" tone="title">Play{key ? ` ${key}` : ""}</Text>
      {error && <Notice tone="bad" title="Could not do that" detail={error} />}
      <RunProgress at={at} a={a?.key === key || !key ? a : null} known={known} steps={DRY_STEPS} pick={picking ? { off, onToggle: toggle, disabled: start.isPending } : undefined}>{panel}</RunProgress>
    </div>
  );
}
