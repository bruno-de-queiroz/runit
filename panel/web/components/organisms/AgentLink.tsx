import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useAgentStop } from "../../lib/agentActions";
import { AGENT_SEEN_KEY, agentChanged, agentQuery, agentSeenQuery, agentWatchedQuery, markAgentSeen } from "../../lib/queries";
import { useToast } from "../../lib/toast";
import { Pill } from "../atoms/Pill";
import { Button } from "../atoms/Button";
import { Icon } from "../atoms/Icon";
import { Spinner } from "../atoms/Spinner";
import { Modal } from "../molecules/Modal";
import { Notice } from "../molecules/Notice";
import { problem } from "../../lib/agentOutcome";
import { askNotifyPermission, notifyAway } from "../../lib/notify";

const DOING: Record<string, string> = { import: "Importing", restore: "Restoring", summary: "Posting the summary", "write-summary": "Writing the summary", play: "Playing" };

// The background agent's task, wherever the page is and even after a refresh (the server keeps the task, so the page only has to ask).
// While it runs: a pill in the header that opens the progress (what it is doing now, everything it did, Stop). When it ends, the runs are read again,
// and the outcome is reported once if no dialog was showing it: a toast when it worked, a pill that opens the reason when it did not.
export function AgentLink() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: t } = useQuery(agentQuery);
  const { data: seen } = useQuery(agentSeenQuery);
  const { data: watched } = useQuery(agentWatchedQuery);
  const [open, setOpen] = useState(false);
  const stop = useAgentStop((id) => markAgentSeen(qc, id)); // a task the runner stopped is not a failure to report
  const running = t?.state === "running";
  const answer = t?.state === "finished" && t.answer && t.id !== seen && t.id !== watched ? t.answer : null;
  const worked = answer?.status === "done";
  // Another tab saw the outcome (or started a newer task): take its marker and read the task again.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === AGENT_SEEN_KEY) { qc.setQueryData(agentSeenQuery.queryKey, e.newValue); void qc.invalidateQueries({ queryKey: ["agent"] }); } };
    window.addEventListener("storage", onStorage);
    const unlisten = agentChanged.listen(() => { void qc.invalidateQueries({ queryKey: ["agent"] }); }); // another tab started, answered or stopped a task
    return () => { window.removeEventListener("storage", onStorage); unlisten(); };
  }, [qc]);
  const was = useRef(false);
  useEffect(() => { if (was.current && !running) { void qc.invalidateQueries({ queryKey: ["runs"] }); } was.current = running; }, [running]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!running) setOpen(false); }, [running]);
  useEffect(() => { if (t && worked && answer) { toast(answer.message); markAgentSeen(qc, t.id); void qc.invalidateQueries({ queryKey: ["runs"] }); } }, [t?.id, worked]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ask for permission once a task is under way; tell the runner (when this tab is not in front) each time it needs them or ends.
  useEffect(() => { if (running) askNotifyPermission(); }, [running]);
  const ran = useRef(new Set<string>()); // only a task this page saw running is told about: one finished before the page opened was reported already
  useEffect(() => {
    if (!t) return;
    if (t.state === "running") ran.current.add(t.id);
    if (t.state !== "finished" || !t.answer || !ran.current.delete(t.id)) return;
    const s = t.answer.status, what = DOING[t.type] ?? "The agent";
    const title = s === "needs_input" ? `${what}: needs your input` : s === "needs_login" ? `${what}: needs you to sign in` : s === "done" ? `${what}: finished` : `${what}: stopped`;
    notifyAway(title, t.answer.message, t.id, () => void navigate(t.type === "play" && t.key ? { to: "/$key/play", params: { key: t.key } } : { to: "/" }));
  }, [t?.id, t?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return null;
  const doing = DOING[t.type] ?? "Working";
  // A play run has its own page (its steps, its questions): the pill goes there instead of opening a small window.
  const playPage = t.type === "play" && t.key ? { to: "/$key/play" as const, params: { key: t.key } } : null;
  if (running && playPage) return <Pill short tone="accent" live {...playPage} title="A play run is in progress. Click to follow it."><Spinner /><span className="truncate">{doing}…</span></Pill>;
  if (playPage && answer && (answer.status === "needs_input" || answer.status === "needs_login")) return <Pill short tone="warn" live {...playPage} title="The play run is waiting for you. Click to answer."><Icon name="alert" className="size-4 flex-none text-warn" /><span className="truncate">{doing}: {answer.status === "needs_login" ? "needs a login" : "needs your input"}</span></Pill>;
  if (running) return (
    <>
      <Pill short tone="accent" live title="The background agent is working. Click to see its progress." onClick={() => setOpen(true)}>
        <Spinner /><span className="truncate">{doing}…</span>
      </Pill>
      <Modal open={open} onClose={() => setOpen(false)} title={doing} description="The background agent is working on this machine. You can close this window; it keeps going."
        actions={<Button variant="danger" disabled={stop.isPending} onClick={() => stop.mutate(t.id)}>Stop</Button>}>
        <Notice tone="working" title="Working" detail={t.events.at(-1) ?? ""} />
      </Modal>
    </>
  );
  if (!answer || worked) return null;
  const failed = answer.status === "failed";
  const { tone, title, detail } = problem(answer, " Start it again from the page that asked.");
  return (
    <>
      <Pill short tone={failed ? "fail" : "mute"} title={`${doing}: ${title.toLowerCase()}. Click to see why.`} onClick={() => setOpen(true)}>
        <span className="truncate">{failed ? `${doing} failed` : `${doing}: ${title.toLowerCase()}`}</span>
      </Pill>
      <Modal open={open} onClose={() => { setOpen(false); markAgentSeen(qc, t.id); }} title={doing}>
        <Notice tone={tone} title={title} detail={detail} />
      </Modal>
    </>
  );
}
