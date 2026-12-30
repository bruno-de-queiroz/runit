import type { KeyboardEvent, PointerEvent } from "react";
import { cx } from "../../lib/cx";

// A drag handle that resizes the thing next to it. Pointer drag, arrow keys (Shift for bigger steps), Home and End for the ends, double-click to reset.
// `grow` says which way makes the size bigger: dragging left grows the right-hand panel, dragging right grows a column, dragging down grows the video.
// What it reports (and announces) is always inside [min, max], so callers need not clamp it.
export function Grip({ axis, grow, label, value, min, max, onChange, onReset, className }: {
  axis: "x" | "y"; grow: "left" | "right" | "down"; label: string; value: number; min: number; max: number;
  onChange: (n: number) => void; onReset: () => void; className?: string;
}) {
  const sign = grow === "left" ? -1 : 1;
  const fit = (n: number) => Math.max(min, Math.min(max, n));
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const edge = e.currentTarget, from = axis === "x" ? e.clientX : e.clientY, start = value;
    edge.setPointerCapture(e.pointerId);
    const move = (m: globalThis.PointerEvent) => onChange(fit(start + sign * ((axis === "x" ? m.clientX : m.clientY) - from)));
    const stop = () => { edge.removeEventListener("pointermove", move); edge.removeEventListener("pointerup", stop); edge.removeEventListener("pointercancel", stop); };
    edge.addEventListener("pointermove", move); edge.addEventListener("pointerup", stop); edge.addEventListener("pointercancel", stop);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 80 : 24, [more, less] = axis === "x" ? (grow === "left" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"]) : ["ArrowDown", "ArrowUp"];
    const to = e.key === more ? value + step : e.key === less ? value - step : e.key === "Home" ? min : e.key === "End" ? max : null;
    if (to !== null) { e.preventDefault(); onChange(fit(to)); }
  };
  return <div role="separator" aria-orientation={axis === "x" ? "vertical" : "horizontal"} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(fit(value))} tabIndex={0} onPointerDown={drag} onKeyDown={key} onDoubleClick={onReset}
    className={cx("touch-none rounded-full hover:bg-action/40 active:bg-action/60 focus-visible:bg-action/60", axis === "x" ? "cursor-col-resize" : "cursor-row-resize", className)} />;
}
