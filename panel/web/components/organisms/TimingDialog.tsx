import { useQuery } from "@tanstack/react-query";
import { analyticsQuery } from "../../lib/queries";
import { Text } from "../atoms/Text";
import { Modal } from "../molecules/Modal";
import { SessionTiming } from "../molecules/SessionTiming";

// How long each test session of this ticket took and where the time went, as runit measured it while the run happened.
export function TimingDialog({ open, onClose, ticketKey }: { open: boolean; onClose: () => void; ticketKey: string }) {
  const { data, error, isPending } = useQuery({ ...analyticsQuery(ticketKey), enabled: open });
  return (
    <Modal open={open} onClose={onClose} title="Timing" description={`Each test session of ${ticketKey}: the phases of the run, and for runs started here, how long the agent worked and how long it waited for you.`}>
      {error ? <Text tone="error">Could not read the timings.</Text> : isPending ? <Text tone="muted">Loading…</Text>
        : data.length ? <div className="grid max-h-96 gap-2 overflow-auto">{data.map((s) => <SessionTiming key={s.startedAt} s={s} />)}</div>
        : <Text tone="muted">No timing was kept for this ticket. It is measured while a run happens, so older runs have none.</Text>}
    </Modal>
  );
}
