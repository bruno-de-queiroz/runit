import type { ReactNode } from "react";
import { cx } from "../../lib/cx";
import { Icon, type IconName } from "../atoms/Icon";
import { Spinner } from "../atoms/Spinner";
import { Text } from "../atoms/Text";

export type NoticeTone = "working" | "ok" | "bad" | "wait";
const LOOK: Record<NoticeTone, { box: string; icon: IconName | null }> = {
  working: { box: "border-accent/45 bg-accent/8 text-accent", icon: null },
  ok: { box: "border-pass/45 bg-pass/8 text-pass", icon: "check" },
  bad: { box: "border-fail/45 bg-fail/8 text-fail", icon: "alert" },
  wait: { box: "border-ink/35 bg-hover text-ink", icon: "info" },
};

// A long message shows its first sentence; the rest is one click away.
function split(detail: string): [string, string] {
  const text = detail.replace(/([.!?])\.+/g, "$1").trim();
  const first = /^[\s\S]*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
  return [first, text.slice(first.length).trim()];
}

// The status of something that is happening or happened, on the same rail as the steps above it: an icon, a short title, the detail, what the user answers (children) and what they can do (action, always the last row).
export function Notice({ tone, title, detail, action, children }: { tone: NoticeTone; title: string; detail?: string; action?: ReactNode; children?: ReactNode }) {
  const look = LOOK[tone];
  const [head, rest] = detail ? split(detail) : ["", ""];
  return (
    <section className={cx("grid grid-cols-[20px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl border p-3.5", look.box)}>
      <span className="mt-0.5 grid place-items-center">{look.icon ? <Icon name={look.icon} /> : <Spinner />}</span>
      <Text tone="label" role="status">{title}</Text>
      {head && <Text className="col-start-2 text-ink">{head}</Text>}
      {rest && <details className="col-start-2 text-ink"><summary className="cursor-pointer text-mute">Show the rest</summary><Text className="pt-1">{rest}</Text></details>}
      {children && <div className="col-start-2 grid gap-3 text-ink">{children}</div>}
      {action && <div className="col-start-2 flex flex-wrap items-center gap-2">{action}</div>}
    </section>
  );
}
