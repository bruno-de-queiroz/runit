import type { ElementType, ReactNode } from "react";
import { cx } from "../../lib/cx";

const TONES = {
  body: "text-ink", muted: "text-mute", small: "text-xs text-mute", heading: "text-lg font-medium text-ink", title: "text-xl font-medium text-ink",
  mono: "font-mono text-xs break-all text-ink", error: "text-fail", label: "font-medium text-ink",
} as const;
export type TextTone = keyof typeof TONES;

// All running text: one place decides sizes and colours, callers only say what the text is.
export function Text({ tone = "body", as: As = "p", className, children, ...rest }: { tone?: TextTone; as?: ElementType; className?: string; children?: ReactNode } & Record<string, unknown>) {
  return <As className={cx("m-0 break-words", TONES[tone], className)} {...rest}>{children}</As>;
}
