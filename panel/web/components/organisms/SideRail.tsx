import type { CSSProperties, ReactNode } from "react";
import { cx } from "../../lib/cx";
import { RAIL, useRail } from "../../lib/useRail";
import { FoldButton } from "../atoms/FoldButton";
import { Grip } from "../molecules/Grip";

// The full-height panel at the right of the detail page. It folds to a thin strip, and its left edge is a handle: drag it, or focus it and use the arrow keys (Shift for bigger steps, Home and End for the ends, double-click to reset).
export function SideRail({ label, children, main, top }: { label: string; children: ReactNode; main: ReactNode; top?: ReactNode }) {
  const { width, folded, resize, reset, fold, max } = useRail();
  return (
    <div className="grid items-start lg:grid-cols-[minmax(0,1fr)_var(--rail)]" style={{ "--rail": `${folded ? RAIL.folded : width}px` } as CSSProperties}>
      <div className="min-w-0">{main}</div>
      <aside aria-label={label} className="relative min-w-0 border-t border-line lg:sticky lg:z-30 lg:top-[var(--head)] lg:flex lg:h-[calc(100vh-var(--head))] lg:flex-col lg:border-t-0 lg:border-l">
        {!folded && <Grip axis="x" grow="left" label="Resize the side panel" value={width} min={RAIL.min} max={max()} onChange={resize} onReset={reset} className="absolute inset-y-0 -left-1 z-10 hidden w-2 lg:block" />}
        <FoldButton expanded={!folded} label={folded ? `Show ${label.toLowerCase()}` : "Collapse side panel"} turn={folded ? "rotate-90" : "-rotate-90"} onClick={() => fold(!folded)} className="absolute top-2 right-2 z-10 hidden lg:grid" />
        {top && <div className={cx("px-6 pt-4 pb-3 lg:flex-none lg:border-b lg:border-line", folded && "lg:hidden")}>{top}</div>}
        <div data-rail-scroll className={cx("min-w-0 px-6 py-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:[scrollbar-gutter:stable]", top ? "lg:pt-4" : "lg:pt-12", folded && "lg:hidden")}>{children}</div>
      </aside>
    </div>
  );
}
