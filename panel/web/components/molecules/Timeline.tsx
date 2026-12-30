import { cx } from "../../lib/cx";
import { shownKind, type Run } from "../../lib/runs";
import { KIND_LABEL, KIND_TONE } from "../atoms/StatusGlyph";

// The bar under the video: a tick per check (coloured by kind), the playhead, click to seek. Positions are a fraction of the clip's length.
export function Timeline({ markers, duration, time, now, onSeek }: { markers: Run["markers"]; duration: number; time: number; now: number; onSeek: (seconds: number) => void }) {
  const at = (s: number) => `calc(1rem + (100% - 2rem) * ${duration ? Math.max(0, Math.min(1, s / duration)) : 0})`;
  return (
    <div aria-label="Timeline, click to seek" className="relative h-8 cursor-pointer rounded-lg bg-chip"
      onClick={(e) => { if (!duration || (e.target as HTMLElement).closest("button")) return; const b = e.currentTarget.getBoundingClientRect(); onSeek(Math.max(0, Math.min(1, (e.clientX - b.left - 16) / (b.width - 32))) * duration); }}>
      {markers.map((m, i) => { const k = shownKind(m); return <button key={i} type="button" aria-label={`${KIND_LABEL[k]} at ${m.at}${m.ac ? `, ${m.ac}` : ""}: ${m.label ?? ""}`} title={`${m.at} ${KIND_LABEL[k]} ${m.ac ?? ""}`} onClick={() => onSeek(m.seconds)} style={{ left: at(m.seconds) }}
        className={cx("absolute top-1 h-6 w-1.5 -translate-x-1/2 cursor-pointer rounded-sm border-0 p-0", KIND_TONE[k], i === now && "outline-2 outline-ink")} />; })}
      <div aria-hidden="true" style={{ left: at(time) }} className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ink" />
    </div>
  );
}
