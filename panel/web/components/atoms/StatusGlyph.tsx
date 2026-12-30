import type { Status } from "../../lib/types";
import type { Shown } from "../../lib/runs";
import { cx } from "../../lib/cx";

export const LABEL: Record<Status, string> = { PASS: "Pass", FAIL: "Fail", BLOCKED: "Blocked", UNVERIFIABLE: "Unverifiable", NOT_RUN: "Not run" };
export const TONE: Record<Status, string> = { PASS: "bg-pass", FAIL: "bg-fail", BLOCKED: "bg-warn", UNVERIFIABLE: "bg-warn", NOT_RUN: "bg-na" };
// The kinds of a check in the clip: a pass, a failure, an error, a question.
export const KIND_LABEL: Record<Shown, string> = { pass: "Pass", fail: "Fail", error: "Error", question: "Question" };
export const KIND_TONE: Record<Shown, string> = { pass: "bg-pass", fail: "bg-fail", error: "bg-fail", question: "bg-warn" };
const FILL: Record<Status | Shown, string> = { ...TONE, ...KIND_TONE };
const MARK: Record<Status | Shown, string> = { PASS: "✓", FAIL: "✕", BLOCKED: "⊘", UNVERIFIABLE: "?", NOT_RUN: "–", pass: "✓", fail: "✕", error: "!", question: "?" };
const TEXT: Record<Status | Shown, string> = { PASS: "text-pass", FAIL: "text-fail", BLOCKED: "text-warn", UNVERIFIABLE: "text-warn", NOT_RUN: "text-na", pass: "text-pass", fail: "text-fail", error: "text-fail", question: "text-warn" };

// The round mark of a verdict, or of a check in the clip (a question is hollow). Meaning is never colour alone: the glyph and the label say it too.
export function StatusGlyph({ status, hollow = status === "question" }: { status: Status | Shown; hollow?: boolean }) {
  return <span aria-hidden="true" className={cx("inline-grid size-4 flex-none place-items-center rounded-full text-[10px] leading-none font-bold", hollow ? cx("shadow-[inset_0_0_0_1.5px_currentColor]", TEXT[status]) : cx("text-surface", FILL[status]))}>{MARK[status]}</span>;
}
