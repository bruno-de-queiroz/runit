import { useQuery } from "@tanstack/react-query";
import { analyticsQuery } from "../../lib/queries";
import { Text } from "../atoms/Text";
import { Modal } from "../molecules/Modal";
import { SessionTiming } from "../molecules/SessionTiming";

// How long each test session of this ticket took and where the time went, as runit measured it while the run happened.
export function TimingDialog({ open, onClose, ticketKey, at }: { open: boolean; onClose: () => void; ticketKey: string; at?: string }) {
  const { data, error, isPending } = useQuery({ ...analyticsQuery(ticketKey), enabled: open });
  // The session this run was made in (the run started while it was going); with none that fits, every session of the ticket.
  const when = at ? Date.parse(at) : NaN;
  const mine = data?.filter((s) => when >= Date.parse(s.startedAt) && when <= (s.endedAt ? Date.parse(s.endedAt) : Infinity));
  const shown = mine?.length ? mine : data;
  return (
    <Modal open={open} onClose={onClose} title="Time and tokens" description={`Where the time and the tokens of ${ticketKey}'s test session went, by phase. Measured by runit while the run happened.`}>
      {error ? <Text tone="error">Could not read the timings.</Text> : isPending ? <Text tone="muted">Loading…</Text>
        : shown?.length ? <div className="grid max-h-96 gap-2 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]">{shown.map((s) => <SessionTiming key={s.startedAt} s={s} />)}</div>
        : <Text tone="muted">No timing was kept for this ticket. It is measured while a run happens, so older runs have none.</Text>}
    </Modal>
  );
}
