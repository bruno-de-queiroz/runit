import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAgentTask, type TaskRequest } from "../../lib/useAgentTask";
import { useToast } from "../../lib/toast";
import { Button, LinkButton } from "../atoms/Button";
import { Input } from "../atoms/Input";
import { Modal } from "../molecules/Modal";
import { Notice, type NoticeTone } from "../molecules/Notice";
import { Field } from "../molecules/Field";
import { Questions } from "../molecules/Questions";
import { RunPicker } from "../molecules/RunPicker";

// Import, restore, writing a summary and posting it are the same flow: start the background agent on this machine, show only what it is doing, let the runner pick runs or answer.
// `request` builds the task from the pasted link (import) or ignores it (the others know what they need). `label` is the button that starts it.
// `startNow`: the button that opened this dialog was itself the confirmation, so the task starts when it opens.
// A task that ends well with nothing to open closes the dialog and says so in a toast.
export function AgentDialog({ open, onClose, title, description, label, askLink, startNow, request }: {
  open: boolean; onClose: () => void; title: string; description: string; label: string; askLink?: boolean; startNow?: boolean; request: (link: string) => TaskRequest | null;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [link, setLink] = useState("");
  const agent = useAgentTask(open, () => { void qc.invalidateQueries({ queryKey: ["runs"] }); });
  const base = request(link.trim());
  const run = (extra: Record<string, unknown> = {}) => { if (base) agent.start.mutate({ ...base, params: { ...base.params, ...extra } }); };
  const t = agent.task, a = t?.answer, running = t?.state === "running" || agent.start.isPending;
  const close = () => { agent.reset(); onClose(); };
  const started = useRef(false);
  useEffect(() => {
    if (!open) { started.current = false; return; }
    if (startNow && base && !started.current) { started.current = true; run(); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const finished = a?.status === "done" && !a.link?.startsWith("https://") ? a.message + (a.imported?.clips !== undefined ? ` ${a.imported.clips} clip/screenshot file(s) copied.` : "") : null;
  useEffect(() => { if (open && finished) { toast(finished); close(); } }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  let notice: { tone: NoticeTone; title: string; detail?: string; body?: React.ReactNode; action?: React.ReactNode } | null = null;
  if (agent.error) notice = { tone: "bad", title: "Could not do that", detail: agent.error };
  else if (running) notice = { tone: "working", title: "Working", detail: t?.events.at(-1) ?? "", action: t && <Button disabled={agent.stop.isPending} onClick={() => agent.stop.mutate(t.id)}>Stop</Button> };
  else if (a?.status === "done") notice = { tone: "ok", title: "Done", detail: a.message + (a.imported?.clips !== undefined ? ` ${a.imported.clips} clip/screenshot file(s) copied.` : ""), body: a.link?.startsWith("https://") && <LinkButton href={a.link} target="_blank" rel="noopener">Open</LinkButton> };
  else if (a?.status === "needs_login") notice = { tone: "wait", title: "Needs a login", detail: `${a.message}. ${a.login?.how ?? ""}`.trim() };
  else if (a?.status === "needs_input") notice = { tone: "wait", title: "Needs your input", detail: a.message, body: a.choose?.runs.length ? <RunPicker choose={a.choose} onPick={(runs) => run({ runs })} /> : a.questions?.length ? <Questions questions={a.questions} onAnswer={(given) => run({ answers: given })} /> : null };
  else if (a) notice = { tone: "bad", title: "It did not work", detail: a.message };

  return (
    <Modal open={open} onClose={close} title={title} description={description}
      actions={!notice || notice.tone !== "wait" ? <Button variant="primary" disabled={!base || running} onClick={() => run()}>{agent.start.isPending ? "Starting…" : label}</Button> : null}>
      {askLink && <Field label="Link"><Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" spellCheck={false} onKeyDown={(e) => { if (e.key === "Enter" && base && !running) run(); }} /></Field>}
      {notice && <Notice tone={notice.tone} title={notice.title} detail={notice.detail} action={notice.action}>{notice.body}</Notice>}
    </Modal>
  );
}
