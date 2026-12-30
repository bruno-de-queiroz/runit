import { cx } from "../../lib/cx";

export type Segment = { key: string; size: number; tone: string; label: string };

// One bar split by share (a run's verdicts, a session's phases); a screen reader hears the parts, and the words beside the bar say the same.
export function SegmentBar({ parts, className }: { parts: Segment[]; className?: string }) {
  if (!parts.length) return null;
  return <div role="img" aria-label={parts.map((p) => p.label).join(", ")} className={cx("flex h-2 overflow-hidden rounded-full bg-chip", className)}>{parts.map((p) => <i key={p.key} style={{ flex: p.size }} className={p.tone} />)}</div>;
}
