import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAgentStart, useAgentStop } from "../lib/agentActions";
import { activeQuery, agentQuery, agentWatchedQuery, markAgentSeen, runsQuery, settingsQuery } from "../lib/queries";
import { read, write } from "../lib/stored";
import { STEPS, type AgentTask } from "../lib/types";
import { Badge } from "../components/atoms/Badge";
import { Button } from "../components/atoms/Button";
import { Input } from "../components/atoms/Input";
import { Logo } from "../components/atoms/Logo";
import { Text } from "../components/atoms/Text";
import { Notice } from "../components/molecules/Notice";
import { Questions } from "../components/molecules/Questions";
import { PlayInputs, type PlayBase } from "../components/organisms/PlayInputs";
import { RunProgress } from "../components/organisms/RunProgress";

const DRY_STEPS = STEPS.map((s) => (s.id === "publishing" ? { ...s, text: "Skipped in a dry run: nothing is uploaded, posted or reassigned." } : s));
const baseKey = (key: string) => `runit.play.${key}`;
const readBase = (key: string): PlayBase | null => { try { const b = JSON.parse(read(baseKey(key)) ?? "null") as PlayBase | null; return b && b.key === key ? b : null; } catch { return null; } };

// "Play": run the play skill as a dry run from here, step by step. It looks like "In progress" (the phases, the criteria and their verdicts as the agent reports them),
// and adds what a person has to do in it: start it, answer the agent's questions, confirm the criteria, log in, stop it. The server keeps the task, so a refresh returns to the same step.
export function PlayPage() {
  const { key: routeKey } = useParams({ strict: false }) as { key?: string };
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: settings } = useQuery(settingsQuery);
  const { data: a } = useQuery(activeQuery);
  const { data: runs } = useQuery(runsQuery);
  const { data: t, isPending } = useQuery(agentQuery);
  const start = useAgentStart();
  const stop = useAgentStop();
  // A finished run stays here until the runner says "again" (kept in this browser, so a refresh shows the result again).
  const [dismissed, setDismissed] = useState(() => read("runit.playDismissed"));
  const mine: AgentTask | null = t?.type === "play" && (!routeKey || t.key === routeKey) && t.id !== dismissed ? t : null;
  // Another tab said "again" for a run: this one lets it go too.
  useEffect(() => { const on = (e: StorageEvent) => { if (e.key === "runit.playDismissed") setDismissed(e.newValue); }; window.addEventListener("storage", on); return () => window.removeEventListener("storage", on); }, []);
  const again = (id: string) => { write("runit.playDismissed", id); setDismissed(id); stop.reset(); start.reset(); };
  const answer = mine?.state === "finished" ? mine.answer : null;
  const [change, setChange] = useState(false);
  const [edit, setEdit] = useState("");
  // This page is showing the task: the header leaves it to us, and what was shown (a result, a failure) is not reported again. A question is not an outcome: it stays pending.
  useEffect(() => { if (!mine) return; qc.setQueryData(agentWatchedQuery.queryKey, mine.id); return () => { qc.setQueryData(agentWatchedQuery.queryKey, null); }; }, [mine?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (mine && answer && (answer.status === "done" || answer.status === "failed")) markAgentSeen(qc, mine.id); }, [mine?.id, answer?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (isPending) return null;

  const key = routeKey ?? mine?.key;
  const base = key ? readBase(key) : null;
  const go = (b: PlayBase, extra: Record<string, unknown> = {}) => start.mutate({ type: "play", params: { ...b, dryRun: true, ...extra } });
  const begin = (b: PlayBase) => { write(baseKey(b.key), JSON.stringify(b)); go(b); if (!routeKey) void navigate({ to: "/$key/play", params: { key: b.key } }); };
  // The next turn of the same run: the agent's session, the runner's answers, and when the run began (the marker the skill wrote).
  const resume = (answers: { id: string; answer: string }[]) => {
    if (!base || !answer?.session) return;
    go(base, { session: answer.session, answers, ...(a?.startedAt ? { since: a.startedAt } : {}) });
    setChange(false); setEdit("");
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

  let panel: React.ReactNode;
  if (!mine) panel = <PlayInputs key={key ?? "new"} ticketKey={routeKey} settings={settings} busy={start.isPending} onStart={begin} />;
  else if (running) panel = <Notice tone="working" title="Working" detail={mine.events.at(-1) ?? ""} action={<Button variant="danger" disabled={stop.isPending} onClick={() => stop.mutate(mine.id)}>Stop</Button>}>
    {mine.events.length > 1 && <ol className="m-0 grid max-h-48 list-none gap-1 overflow-auto p-0 text-mute">{mine.events.slice(0, -1).map((e, i) => <li key={i}>{e}</li>)}</ol>}
  </Notice>;
  else if (!answer) panel = null;
  else if (answer.status === "done") panel = (
    <div className="grid gap-3">
      <Notice tone="ok" title="Dry run finished" detail={answer.message} />
      {answer.played?.runs.map((r) => (
        <div key={r.runId} className="flex flex-wrap items-center gap-3">
          <Link to="/$key/$run" params={{ key: answer.played?.key ?? "", run: r.runId }} className="font-mono">{r.runId}</Link>{r.team && <Text tone="muted">{r.team}</Text>}
          {(["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"] as const).filter((s) => r.counts[s]).map((s) => <Badge key={s} status={s} count={r.counts[s]} />)}
        </div>
      ))}
      <div><Button onClick={() => again(mine.id)}>Run it again</Button></div>
    </div>
  );
  else if (answer.status === "needs_login") panel = (
    <Notice tone="wait" title="Needs a login" detail={`${answer.message}. ${answer.login?.how ?? "Log in in the Chrome window that opened, then press Continue."}`.trim()}
      action={<Button variant="primary" disabled={start.isPending} onClick={() => resume([{ id: "continue", answer: "continue" }])}>Continue</Button>} />
  );
  else if (answer.status === "needs_input" && checkpoint) panel = (
    <Notice tone="wait" title="Run these criteria?" detail={answer.message}>
      <div className="grid gap-2">
        <Text tone="muted">{checkpoint.text}</Text>
        {change && <Input value={edit} onChange={(e) => setEdit(e.target.value)} maxLength={300} placeholder="What should change?" />}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={start.isPending} onClick={() => resume([{ id: "run-criteria", answer: "Run these criteria" }])}>Run these criteria</Button>
          {change ? <Button disabled={start.isPending || !edit.trim()} onClick={() => resume([{ id: "run-criteria", answer: `Change them: ${edit.trim()}` }])}>Send the change</Button> : <Button onClick={() => setChange(true)}>Change them</Button>}
        </div>
      </div>
    </Notice>
  );
  else if (answer.status === "needs_input") panel = <Notice tone="wait" title="Needs your input" detail={answer.message}><Questions key={mine.id} questions={answer.questions ?? []} onAnswer={resume} /></Notice>;
  else panel = (
    <Notice tone="bad" title="It did not work" detail={answer.message} action={<Button onClick={() => again(mine.id)}>Start again</Button>} />
  );
  if (answer && (answer.status === "needs_input" || answer.status === "needs_login")) panel = <>{panel}<div><Button variant="text" disabled={start.isPending} onClick={over}>Start over</Button></div></>;
  const missingBase = !!mine && !base && !running && (answer?.status === "needs_input" || answer?.status === "needs_login");

  return (
    <div className="mx-auto grid max-w-3xl gap-5 py-6">
      <Logo size={96} />
      <Text as="h2" tone="title">Play{key ? ` ${key}` : ""}</Text>
      <Text tone="muted">{mine ? "An agent tests this ticket in the browser, one step at a time. It stops and asks when it needs you. This page updates by itself and keeps its place if you refresh." : "Start a dry run of the play skill from here. The agent reads the ticket, lists the acceptance criteria for you to confirm, then tests each team's journey in a browser."}</Text>
      {error && <Notice tone="bad" title="Could not do that" detail={error} />}
      {missingBase && <Notice tone="wait" title="This browser lost the run's inputs" detail="Stop it and start the run again from this page." />}
      <RunProgress at={at} a={a?.key === key || !key ? a : null} known={known} steps={DRY_STEPS}>{panel}</RunProgress>
    </div>
  );
}
