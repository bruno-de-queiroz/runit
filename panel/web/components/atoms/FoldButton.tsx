import { cx } from "../../lib/cx";
import { Icon } from "./Icon";

// The round chevron button that folds a panel. `turn` is the rotation that points the chevron the way the panel goes when pressed.
export function FoldButton({ expanded, label, turn, onClick, className }: { expanded: boolean; label: string; turn: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" aria-expanded={expanded} aria-label={label} title={label} onClick={onClick} className={cx("grid size-8 flex-none cursor-pointer place-items-center rounded-full text-mute hover:bg-hover hover:text-ink", className)}>
      <Icon name="chevron" className={cx("size-4", turn)} />
    </button>
  );
}
