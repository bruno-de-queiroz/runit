import type { ReactNode } from "react";
import { plural } from "../../lib/format";
import { STEPS, type Active } from "../../lib/types";
import { Checkbox } from "../atoms/Checkbox";
import { LABEL, StatusGlyph } from "../atoms/StatusGlyph";
import { Text } from "../atoms/Text";
import { RunMeta } from "../molecules/RunMeta";
import { Steps } from "../molecules/Steps";

export type Pick = { off: ReadonlySet<string>; onToggle: (id: string, on: boolean) => void; disabled: boolean };

// The body both "In progress" and the Play page show for a run, on one rail: who and where, the phases (with what each found), the acceptance criteria with the verdict of each so far
// (or, with `pick`, a box on each to choose what runs), then the agent's own panel (children) last: what is settled above, what the person has to do now at the bottom. `a` is the active-run marker, null before the run has written one.
export function RunProgress({ at, a, known, steps = STEPS, pick, children }: { at: number; a: Active | null | undefined; known: (key: string) => boolean; steps?: readonly { id: string; label: string; text: string }[]; pick?: Pick; children?: ReactNode }) {
  const acs = a?.acs ?? [];
  const groups = [...new Set(acs.map((c) => c.journey ?? ""))];
  const checked = acs.filter((c) => c.status && c.status !== "NOT_RUN").length;
  const notes: Record<string, string> = {};
  if (acs.length) notes.extract = `${plural(acs.length, "criterion", "criteria")} found`;
  if (checked) notes.testing = `${checked} of ${acs.length} checked`;
  return (
    <>
      {a && <RunMeta a={a} known={known} />}
      <Steps steps={steps} at={at} notes={notes} />
      {groups.length > 0 && <section className="grid gap-2"><Text as="h3" tone="heading">Acceptance criteria ({acs.length})</Text>
        {groups.map((g) => <div key={g} className="grid gap-1.5">{g && groups.length > 1 && <Text as="h4" tone="label" className="pl-8">{g}</Text>}
          <ul className="m-0 grid list-none gap-1.5 p-0">{acs.filter((c) => (c.journey ?? "") === g).map((c) => {
            const status = c.status ?? "NOT_RUN";
            return <li key={`${g}${c.id}`} className="grid grid-cols-[20px_4ch_minmax(0,1fr)] items-start gap-x-3">
              <span className="mt-0.5 grid place-items-center">{pick
                ? <Checkbox checked={!pick.off.has(c.id)} onChange={(v) => pick.onToggle(c.id, v)} label={`Run ${c.id}`} disabled={pick.disabled} />
                : <><StatusGlyph status={status} hollow={status === "NOT_RUN"} /><span className="sr-only">{LABEL[status]}</span></>}</span>
              <span className="font-mono text-mute">{c.id}</span>
              <span title={typeof c.confidence === "number" ? `The agent is ${c.confidence} sure this is an acceptance criterion` : undefined}>{c.text}</span>
            </li>;
          })}</ul></div>)}
      </section>}
      {children}
    </>
  );
}
