import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { when } from "../../lib/format";
import type { Run } from "../../lib/runs";
import { Button } from "../atoms/Button";
import { Tabs } from "../atoms/Tabs";
import { Text } from "../atoms/Text";
import { Markdown } from "../molecules/Markdown";
import { Modal } from "../molecules/Modal";
import { AgentDialog } from "./AgentDialog";

type Summary = { base: string; text: string; modifiedTime: string };
type Action = "generate" | "post";

// The summary of this run, as a local markdown file. With none yet, an agent on this machine writes it (Generate). With one, the runner can edit it and
// post it to the ticket (Post), also by an agent. Save shows only while the text differs from what is saved; Post only for a filled summary that is saved.
export function SummaryDialog({ open, onClose, ticketKey, inRun }: { open: boolean; onClose: () => void; ticketKey: string; inRun: Run[] }) {
  const qc = useQueryClient();
  const ids = inRun.map((x) => x.runId);
  const queryKey = ["summary", ticketKey];
  const { data, error, isPending } = useQuery({ queryKey, enabled: open, queryFn: () => api<{ summaries: Summary[] }>(`/api/summary?key=${encodeURIComponent(ticketKey)}`) });
  const found = data?.summaries.filter((d) => ids.some((id) => id === d.base || id.startsWith(`${d.base}-`))).sort((a, b) => b.base.length - a.base.length)[0];
  const [view, setView] = useState("preview"), [text, setText] = useState(""), [action, setAction] = useState<Action | null>(null);
  useEffect(() => { setText(found?.text ?? ""); }, [found?.text]);
  const save = useMutation({
    mutationFn: () => fetch(`/api/summary/${encodeURIComponent(ticketKey)}/${encodeURIComponent(found?.base ?? "")}`, { method: "PUT", headers: { "content-type": "text/markdown" }, body: text })
      .then(async (r) => { if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? String(r.status)); }),
    onSuccess: () => qc.setQueryData<{ summaries: Summary[] }>(queryKey, (d) => d && { summaries: d.summaries.map((s) => (s.base === found?.base ? { ...s, text } : s)) }),
  });

  const saved = found?.text ?? "";
  const filled = !!saved.trim(), empty = !isPending && !error && !filled;
  const dirty = filled && text !== saved;
  const state = error ? "Could not read the summary." : isPending ? "Loading…" : empty ? "" : save.isSuccess && !dirty ? "Saved. Nothing was sent." : save.error ? `Not saved: ${save.error.message}` : found ? `Summary from ${when(found.modifiedTime)}` : "";
  const done = () => { setAction(null); void qc.invalidateQueries({ queryKey }); onClose(); };

  return (
    <>
      <Modal open={open && !action} onClose={onClose} title="Summary" description="Edit the summary here. Generate writes one from the run's results, on this machine. Nothing is sent until you post it."
        actions={<>
          <Text tone="muted" role="status" className="mr-auto">{state}</Text>
          {dirty && <Button disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>}
          {empty && <Button variant="primary" onClick={() => setAction("generate")}>Generate</Button>}
          {filled && !dirty && <Button variant="primary" onClick={() => setAction("post")}>Post</Button>}
        </>}>
        {empty && <Text tone="small">There is no summary for this run yet. Generate one from the results of the run.</Text>}
        {filled && <>
          <Tabs label="Summary view" value={view} onChange={setView} items={[{ value: "preview", content: "Preview" }, { value: "code", content: "Markdown" }]} />
          {view === "code"
            ? <textarea aria-label="Summary markdown" value={text} onChange={(e) => { setText(e.target.value); save.reset(); }} className="min-h-72 w-full rounded-lg border border-line bg-bg p-3 font-mono text-xs" />
            : <div className="max-h-96 overflow-auto">{text.trim() ? <Markdown source={text} /> : <Text tone="muted">Nothing to preview.</Text>}</div>}
        </>}
      </Modal>
      <AgentDialog open={open && action === "generate"} onClose={done} startNow title={`Generate the summary for ${ticketKey}`} label="Generate"
        description="An agent on this machine writes the summary from this run's results, in the usual layout. It is saved here and nothing is sent anywhere."
        request={() => ({ type: "write-summary", params: { key: ticketKey, runs: ids } })} />
      <AgentDialog open={open && action === "post" && !!found} onClose={done} startNow title={`Post the summary for ${ticketKey}`} label="Post"
        description={`An agent on this machine posts ${found?.base ?? ""}-summary.md as one comment on the ticket, with the ticket tool you chose at setup. The text is posted as it is saved.`}
        request={() => ({ type: "summary", params: { key: ticketKey, base: found?.base ?? "" } })} />
    </>
  );
}
