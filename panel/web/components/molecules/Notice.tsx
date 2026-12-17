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
  wait: { box: "border-line bg-hover text-mute", icon: "info" },
};

// The status of something that is happening or happened: an icon, a short title, the detail, and what the user can do (action) or answer (children).
export function Notice({ tone, title, detail, action, children }: { tone: NoticeTone; title: string; detail?: string; action?: ReactNode; children?: ReactNode }) {
  const look = LOOK[tone];
  return (
    <section className={cx("grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border p-3.5", look.box)}>
      {look.icon ? <Icon name={look.icon} /> : <Spinner />}
      <Text tone="label" role="status">{title}</Text>
      <div>{action}</div>
      {detail && <Text className="col-start-2 col-end-4 text-ink">{detail}</Text>}
      {children && <div className="col-start-2 col-end-4 grid gap-3 text-ink">{children}</div>}
    </section>
  );
}
