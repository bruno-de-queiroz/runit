import { RunDetail } from "../components/organisms/RunDetail";
import { EmptyState } from "../components/molecules/EmptyState";
import { useDropped } from "../lib/dropped";

// The clip that was dropped on the page, shown like any run but kept off the server: no summary, no publish state, nothing to delete.
export function LocalPage() {
  const { ticket } = useDropped();
  return ticket ? <RunDetail ticket={ticket} local /> : <EmptyState title="No clip opened">Drop a .webm clip recorded by runit anywhere on this page to open it here.</EmptyState>;
}
