import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { localFiles, onlyRemote, remoteOf, type Run, type Ticket } from "../../lib/runs";
import { Button } from "../atoms/Button";
import { Icon } from "../atoms/Icon";
import { AgentDialog } from "./AgentDialog";
import { DeleteDialog } from "./DeleteDialog";
import { SummaryDialog } from "./SummaryDialog";
import { TimingDialog } from "./TimingDialog";

// What can be done with this run: read or post its summary, bring back deleted clips, delete it from this machine.
export function RunActions({ ticket, run, inRun }: { ticket: Ticket; run: Run; inRun: Run[] }) {
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"summary" | "timing" | "restore" | "free" | null>(null);
  const remote = remoteOf(ticket);
  const close = () => setDialog(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button onClick={() => setDialog("summary")}>Summary</Button>
      <Button icon aria-label="Time and tokens per phase" title="Time and tokens per phase" onClick={() => setDialog("timing")}><Icon name="clock" className="size-4" /></Button>
      {onlyRemote(run) && remote?.url && <Button onClick={() => setDialog("restore")}>Restore deleted files</Button>}
      {(!onlyRemote(run) || localFiles(run).length > 0) && <Button variant="dangerQuiet" onClick={() => setDialog("free")}>Delete</Button>}
      <SummaryDialog open={dialog === "summary"} onClose={close} ticketKey={ticket.key} inRun={inRun} />
      <TimingDialog open={dialog === "timing"} onClose={close} ticketKey={ticket.key} at={run.startedAt} />
      <AgentDialog open={dialog === "restore"} onClose={close} title="Restore deleted files" label="Restore" description="An agent on this machine fetches the clip and screenshots from the remote copy and runit imports them, so this page plays them again."
        request={() => ({ type: "restore", params: { key: ticket.key, runs: [run.runId] } })} />
      <DeleteDialog open={dialog === "free"} onClose={close} tickets={[ticket]} runId={run.runId} onDone={(mode) => { if (mode === "entry") void navigate({ to: "/" }); }} />
    </div>
  );
}

