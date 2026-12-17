import { cx } from "../../lib/cx";
import type { Shown } from "../../lib/runs";

export const KIND_LABEL: Record<Shown, string> = { pass: "Pass", fail: "Fail", error: "Error", question: "Question" };
const GLYPH: Record<Shown, string> = { pass: "✓", fail: "✕", error: "!", question: "?" };
export const KIND_TONE: Record<Shown, string> = { pass: "bg-pass", fail: "bg-fail", error: "bg-fail", question: "bg-warn" };

// The mark of one check in the clip: a round glyph (question is hollow). Same look as StatusGlyph, for check kinds.
export function Mark({ kind }: { kind: Shown }) {
  return <span aria-hidden="true" className={cx("inline-grid size-4 flex-none place-items-center rounded-full text-[10px] leading-none font-bold", kind === "question" ? "text-warn shadow-[inset_0_0_0_1.5px_currentColor]" : cx("text-surface", KIND_TONE[kind]))}>{GLYPH[kind]}</span>;
}
