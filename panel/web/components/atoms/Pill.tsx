import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

export type PillTone = "chip" | "accent" | "fail" | "mute" | "warn";
const TONE: Record<PillTone, string> = { chip: "bg-chip text-ink", accent: "bg-accent/12 text-accent", fail: "bg-fail/12 text-fail", mute: "bg-hover text-mute", warn: "bg-warn/15 text-ink" };

// A rounded status in the header that opens something: a page (`to`) or a dialog (`onClick`). `live` marks it as a status the screen reader announces.
export function Pill({ tone, title, to, params, onClick, live, short, children }: { tone: PillTone; title: string; to?: "/running" | "/$key/play"; params?: { key: string }; onClick?: () => void; live?: boolean; short?: boolean; children: ReactNode }) {
  const cls = `inline-flex ${short ? "max-w-[min(18rem,45vw)] " : ""}items-center gap-2 rounded-full px-3 py-1 ${TONE[tone]}`;
  const role = live ? "status" : undefined;
  if (to === "/$key/play" && params) return <Link to={to} params={params} role={role} title={title} className={cls}>{children}</Link>;
  return to === "/running" ? <Link to={to} role={role} title={title} className={cls}>{children}</Link> : <button type="button" role={role} title={title} onClick={onClick} className={cls}>{children}</button>;
}
