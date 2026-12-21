import { ORDER, type Counts } from "../../lib/runs";
import { LABEL, TONE } from "../atoms/StatusGlyph";

// The share of each verdict in a run, as one bar (the counts beside it say the same in words).
export function ProgressBar({ counts }: { counts: Counts }) {
  const parts = ORDER.filter((s) => counts[s]);
  if (!parts.length) return null;
  return <div role="img" aria-label={parts.map((s) => `${counts[s]} ${LABEL[s]}`).join(", ")} className="flex h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-chip">{parts.map((s) => <i key={s} style={{ flex: counts[s] }} className={TONE[s]} />)}</div>;
}
