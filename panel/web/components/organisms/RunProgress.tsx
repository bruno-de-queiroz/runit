import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { minsSince, plural, when } from "../../lib/format";
import { STEPS, type Active } from "../../lib/types";
import { Badge } from "../atoms/Badge";
import { Text } from "../atoms/Text";
import { Facts } from "../molecules/Facts";
import { Steps } from "../molecules/Steps";

// The body both "In progress" and the Play page show for a run: the phases, what is being tested and the acceptance criteria with the verdict of each so far
// (`criteria` false while a panel in `children` already lists them for review), then the agent's own panel (children) last: what is settled above, what the person has to do now at the bottom. `a` is the active-run marker, null before the run has written one.
export function RunProgress({ at, a, known, steps = STEPS, criteria = true, children }: { at: number; a: Active | null | undefined; known: (key: string) => boolean; steps?: readonly { id: string; label: string; text: string }[]; criteria?: boolean; children?: ReactNode }) {
  const ticket = a && (known(a.key) ? <Link to="/$key" params={{ key: a.key }}>{a.key}</Link> : a.key);
  const groups = a?.acs ? [...new Set(a.acs.map((c) => c.team ?? ""))] : [];
  return (
    <>
      <Steps steps={steps} at={at} />
      {a && <>
        <Facts items={[["Ticket", <>{ticket}{a.title && ` · ${a.title}`}</>], ["Team", a.team], ["Project", a.project], ["Environment", a.env], ["Locale", a.locale], ["Run", a.runId], ["Started", `${when(a.startedAt)} · ${minsSince(a.startedAt)} min ago`]]} />
        {criteria && groups.length > 0 && <section className="grid gap-2"><Text as="h3" tone="heading">Acceptance criteria <Text as="span" tone="small">{plural(a.acs?.length ?? 0, "criterion", "criteria")}</Text></Text>
          {groups.map((g) => <div key={g} className="grid gap-1.5">{g && <Text as="h4" tone="label">{g}</Text>}
            <ul className="m-0 grid list-none gap-1.5 p-0">{a.acs?.filter((c) => (c.team ?? "") === g).map((c) => <li key={`${g}${c.id}`} className="flex items-start gap-2"><Badge status={c.status ?? "NOT_RUN"} label="" /><span className="font-mono text-mute">{c.id}</span><span>{c.text}{typeof c.confidence === "number" && <Text as="span" tone="small" title="How sure the agent is that this is an acceptance criterion"> · confidence {c.confidence}</Text>}</span></li>)}</ul></div>)}
        </section>}
      </>}
      {children}
    </>
  );
}
