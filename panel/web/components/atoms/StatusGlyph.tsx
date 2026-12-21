import type { Status } from "../../lib/types";
import { cx } from "../../lib/cx";

export const LABEL: Record<Status, string> = { PASS: "Pass", FAIL: "Fail", BLOCKED: "Blocked", UNVERIFIABLE: "Unverifiable", NOT_RUN: "Not run" };
const MARK: Record<Status, string> = { PASS: "✓", FAIL: "✕", BLOCKED: "⊘", UNVERIFIABLE: "?", NOT_RUN: "–" };
export const TONE: Record<Status, string> = { PASS: "bg-pass", FAIL: "bg-fail", BLOCKED: "bg-warn", UNVERIFIABLE: "bg-warn", NOT_RUN: "bg-na" };
const TEXT: Record<Status, string> = { PASS: "text-pass", FAIL: "text-fail", BLOCKED: "text-warn", UNVERIFIABLE: "text-warn", NOT_RUN: "text-na" };

// The round mark of a verdict. Meaning is never colour alone: the glyph and the label say it too.
export function StatusGlyph({ status, hollow }: { status: Status; hollow?: boolean }) {
  return <span aria-hidden="true" className={cx("inline-grid size-4 flex-none place-items-center rounded-full text-[10px] leading-none font-bold", hollow ? cx("shadow-[inset_0_0_0_1.5px_currentColor]", TEXT[status]) : cx("text-surface", TONE[status]))}>{MARK[status]}</span>;
}
