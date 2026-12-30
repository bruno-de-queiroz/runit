import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { plural } from "../../lib/format";
import { runsQuery } from "../../lib/queries";
import { freeable, held, localFiles, type Ticket } from "../../lib/runs";
import { Button } from "../atoms/Button";
import { Checkbox } from "../atoms/Checkbox";
import { Radio } from "../atoms/Radio";
import { Text } from "../atoms/Text";
import { Modal } from "../molecules/Modal";

type Mode = "local" | "entry";
const names = (l: string[]) => `${l.slice(0, 4).join(", ")}${l.length > 4 ? ", …" : ""}`;
const heldRemotely = (t: Ticket) => t.runs.length > 0 && t.runs.every(held);

// Delete from this machine, for the picked tickets or for one run of a ticket. Two things can go: only the clips and screenshots (the run files and summaries stay, and runit links to the remote copies),
// or the whole entry (run files, clips, screenshots, summaries and markers). What is held remotely goes after one tick; what is not is named and goes only if its own red box is ticked as well.
export function DeleteDialog({ open, onClose, tickets, runId, onDone }: { open: boolean; onClose: () => void; tickets: Ticket[]; runId?: string; onDone: (mode: Mode) => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>("local"), [risk, setRisk] = useState(false), [ack, setAck] = useState(false), [state, setState] = useState<{ status?: string; pending: boolean; error?: string }>({ pending: false });
  useEffect(() => { if (open) { setMode("local"); setRisk(false); setAck(false); setState({ pending: false }); } }, [open]);
  const pick = (m: string) => { setMode(m as Mode); setRisk(false); setAck(false); };

  const runs = tickets.flatMap((t) => t.runs.filter((r) => (!runId || r.runId === runId) && localFiles(r).length).map((r) => ({ t, r })));
  const entry = mode === "entry";
  const safeRuns = runs.filter(({ r }) => freeable(r)), riskyRuns = runs.filter(({ r }) => !freeable(r));
  const safeTickets = tickets.filter(heldRemotely), riskyTickets = tickets.filter((t) => !heldRemotely(t));
  const safe = entry ? safeTickets.length : safeRuns.length, risky = entry ? riskyTickets.length : riskyRuns.length;
  const files = (l: typeof runs) => l.reduce((c, { r }) => c + localFiles(r).length, 0);
  const rolled = (l: Ticket[]) => l.reduce((c, t) => c + t.runs.length, 0);

  const go = async () => {
    const targets = entry ? [...safeTickets, ...(risk ? riskyTickets : [])].map((t) => ({ path: `/api/local/${encodeURIComponent(t.key)}`, force: !heldRemotely(t) }))
      : [...safeRuns, ...(risk ? riskyRuns : [])].map(({ t, r }) => ({ path: `/api/local/${encodeURIComponent(t.key)}/${encodeURIComponent(r.runId)}`, force: !freeable(r) }));
    let failed = 0;
    for (const [i, x] of targets.entries()) {
      setState({ pending: true, status: `Deleting ${i + 1} of ${targets.length}…` });
      try { await api(x.force ? `${x.path}?force=1` : x.path, { method: "DELETE" }); } catch { failed++; }
    }
    await qc.invalidateQueries({ queryKey: runsQuery.queryKey });
    if (failed) setState({ pending: false, error: `${failed} could not be deleted.` });
    else { setState({ pending: false }); onClose(); onDone(mode); }
  };

  const what = runId ? "this run" : "the picked tickets";
  return (
    <Modal open={open} onClose={onClose} title={tickets.length === 1 ? `Delete ${tickets[0]?.key ?? ""}` : `Delete ${plural(tickets.length, "ticket")}`} actions={<Button variant="danger" disabled={state.pending || !ack || !(safe || (risk && risky))} onClick={() => void go()} busy={state.pending} busyLabel="Working…">Delete</Button>}>
      <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="sr-only">What to delete</legend>
        <Radio name="free-mode" value="local" checked={!entry} onChange={pick} label="Local files only" help="The clips and screenshots. The run files and summaries stay." />
        <Radio name="free-mode" value="entry" checked={entry} onChange={pick} label={runId ? "The ticket's whole local entry" : "The whole local entry"} help="Run files, clips, screenshots, summaries and markers." />
      </fieldset>
      <Text>{entry
        ? safe ? `${plural(safe, "ticket")} fully held remotely: the whole local entry (${plural(rolled(safeTickets), "journey run")} with their files, summaries and markers) will be deleted. Summaries exist only on this machine.` : `Nothing in ${what} is fully held remotely, so only the red box below can delete it.`
        : safe ? `${plural(safe, "journey run")} held remotely: ${plural(files(safeRuns), "local file")} (clips and screenshots) will be deleted, and runit will link to the remote copies. The run files and summaries stay.` : runs.length ? `Nothing in ${what} is held remotely, so only the red box below can delete it.` : `${what[0]?.toUpperCase()}${what.slice(1)} has no local clips or screenshots to delete. Choose the whole entry to remove its run files.`}</Text>
      {risky > 0 && <label className="flex items-start gap-3 rounded-lg border border-fail p-3 text-fail"><Checkbox label="Also delete what is not held remotely" checked={risk} onChange={setRisk} />
        <span>{entry ? `${plural(riskyTickets.length, "ticket")} ${riskyTickets.length === 1 ? "has" : "have"} runs that are not held remotely: ${names(riskyTickets.map((t) => t.key))}. Also delete their whole entries. Run files and summaries would exist nowhere else.`
          : `${plural(riskyRuns.length, "journey run")} not (fully) held remotely: ${names(riskyRuns.map(({ r }) => r.runId))}. Also delete ${plural(files(riskyRuns), "local file")} of ${riskyRuns.length === 1 ? "this run" : "these runs"}. They would be gone for good.`}</span></label>}
      <label className="flex items-start gap-3"><Checkbox label="I understand" checked={ack} onChange={setAck} /><span>{risk && risky ? "I understand that what is not held remotely will be gone for good." : "I understand that once deleted, these will only be available from the remote copy."}</span></label>
      {state.status && <Text tone="muted" role="status">{state.status}</Text>}{state.error && <Text tone="error" role="alert">{state.error}</Text>}
    </Modal>
  );
}
