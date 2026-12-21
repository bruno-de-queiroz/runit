import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { agentQuery, agentSeenQuery, markAgentSeen } from "../../lib/queries";
import { useToast } from "../../lib/toast";
import { Button } from "../atoms/Button";
import { Spinner } from "../atoms/Spinner";
import { Modal } from "../molecules/Modal";
import { Notice } from "../molecules/Notice";

const DOING: Record<string, string> = { import: "Importing", restore: "Restoring", summary: "Posting the summary", "write-summary": "Writing the summary" };

// The background agent's task, wherever the page is and even after a refresh (the server keeps the task, so the page only has to ask).
// While it runs: a pill in the header that opens the progress (what it is doing now, everything it did, Stop). When it ends, the runs are read again,
// and the outcome is reported once if no dialog was showing it: a toast when it worked, a pill that opens the reason when it did not.
export function AgentLink() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data: t } = useQuery(agentQuery);
  const { data: seen } = useQuery(agentSeenQuery);
  const [open, setOpen] = useState(false);
  const stop = useMutation({ mutationFn: (id: string) => api(`/api/agent/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["agent"] }) });
  const running = t?.state === "running";
  const answer = t?.state === "finished" && t.answer && t.id !== seen ? t.answer : null;
  const worked = answer?.status === "done";
  const was = useRef(false);
  useEffect(() => { if (was.current && !running) { void qc.invalidateQueries({ queryKey: ["runs"] }); } was.current = running; }, [running]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!running) setOpen(false); }, [running]);
  useEffect(() => { if (t && worked && answer) { toast(answer.message); markAgentSeen(qc, t.id); void qc.invalidateQueries({ queryKey: ["runs"] }); } }, [t?.id, worked]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return null;
  const doing = DOING[t.type] ?? "Working";
  if (running) return (
    <>
      <button type="button" role="status" title="The background agent is working. Click to see its progress." onClick={() => setOpen(true)} className="inline-flex max-w-72 items-center gap-2 rounded-full bg-accent/12 px-3 py-1 text-accent">
        <Spinner /><span className="truncate">{doing}…</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={doing} description="The background agent is working on this machine. You can close this window; it keeps going."
        actions={<Button variant="danger" disabled={stop.isPending} onClick={() => stop.mutate(t.id)}>Stop</Button>}>
        <Notice tone="working" title="Working" detail={t.events.at(-1) ?? ""}>
          {t.events.length > 1 && <ol className="m-0 grid max-h-48 list-none gap-1 overflow-auto p-0 text-mute">{t.events.slice(0, -1).map((e, i) => <li key={i}>{e}</li>)}</ol>}
        </Notice>
      </Modal>
    </>
  );
  if (!answer || worked) return null;
  const failed = answer.status === "failed";
  const title = failed ? "It did not work" : answer.status === "needs_login" ? "Needs a login" : "Needs your input";
  const detail = answer.status === "needs_login" ? `${answer.message}. ${answer.login?.how ?? ""}`.trim() : answer.status === "needs_input" ? `${answer.message} Start it again from the page that asked.` : answer.message;
  return (
    <>
      <button type="button" role="status" title={`${doing}: ${title.toLowerCase()}. Click to see why.`} onClick={() => setOpen(true)} className={`inline-flex max-w-72 items-center gap-2 rounded-full px-3 py-1 ${failed ? "bg-fail/12 text-fail" : "bg-hover text-mute"}`}>
        <span className="truncate">{failed ? `${doing} failed` : `${doing}: ${title.toLowerCase()}`}</span>
      </button>
      <Modal open={open} onClose={() => { setOpen(false); markAgentSeen(qc, t.id); }} title={doing}>
        <Notice tone={failed ? "bad" : "wait"} title={title} detail={detail} />
      </Modal>
    </>
  );
}
