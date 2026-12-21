import { cx } from "../../lib/cx";
import { Icon } from "../atoms/Icon";

// An ordered list of phases: the ones before `at` are done, `at` is the one happening now.
export function Steps({ steps, at }: { steps: readonly { id: string; label: string; text: string }[]; at: number }) {
  return (
    <ol className="m-0 grid list-none gap-3 p-0">
      {steps.map((s, i) => (
        <li key={s.id} aria-current={i === at ? "step" : undefined} className={cx("grid grid-cols-[20px_1fr] gap-x-3", i > at && "text-mute")}>
          <span aria-hidden="true" className={cx("mt-0.5 grid size-5 place-items-center rounded-full border", i < at ? "border-pass bg-pass text-surface" : i === at ? "border-ink text-ink" : "border-line")}>{i < at ? <Icon name="check" className="size-4" /> : i === at ? <span className="size-2 animate-pulse rounded-full bg-accent" /> : null}</span>
          <span className="font-medium">{s.label}</span><span className="col-start-2 text-mute">{s.text}</span>
        </li>
      ))}
    </ol>
  );
}
