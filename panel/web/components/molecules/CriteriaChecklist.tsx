import { useState } from "react";
import type { Active } from "../../lib/types";
import { Button } from "../atoms/Button";
import { Checkbox } from "../atoms/Checkbox";
import { Input } from "../atoms/Input";
import { Text } from "../atoms/Text";

type Criteria = NonNullable<NonNullable<Active>["acs"]>;

// The criteria the agent extracted, each with a box: run them all, run the ticked ones, or say what to change. Nothing runs before this is answered.
export function CriteriaChecklist({ acs, busy, onRun, onChange }: { acs: Criteria; busy: boolean; onRun: (answer: string) => void; onChange: (what: string) => void }) {
  const [off, setOff] = useState<Set<string>>(new Set());
  const [changing, setChanging] = useState(false);
  const [what, setWhat] = useState("");
  const picked = acs.filter((c) => !off.has(c.id));
  const toggle = (id: string, on: boolean) => setOff((o) => { const n = new Set(o); if (on) n.delete(id); else n.add(id); return n; });
  const groups = [...new Set(acs.map((c) => c.team ?? ""))];
  return (
    <div className="grid gap-3">
      {groups.map((g) => (
        <div key={g} className="grid gap-1.5">
          {g && <Text as="h4" tone="label">{g}</Text>}
          <ul className="m-0 grid list-none gap-2 p-0">
            {acs.filter((c) => (c.team ?? "") === g).map((c) => (
              <li key={`${g}${c.id}`} className="grid grid-cols-[auto_auto_1fr] items-start gap-x-3">
                <span className="pt-0.5"><Checkbox checked={!off.has(c.id)} onChange={(v) => toggle(c.id, v)} label={`Run ${c.id}`} disabled={busy} /></span>
                <span className="font-mono text-mute">{c.id}</span>
                <span>{c.text}{typeof c.confidence === "number" && <Text as="span" tone="small" title="How sure the agent is that this is an acceptance criterion"> · confidence {c.confidence}</Text>}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {changing && <Input value={what} onChange={(e) => setWhat(e.target.value)} maxLength={300} placeholder="What should change?" />}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={busy || picked.length === 0}
          onClick={() => onRun(picked.length === acs.length ? "Run these criteria" : `Run only these criteria: ${picked.map((c) => c.id).join(", ")}. Do not run the others; mark them NOT_RUN with the reason "not selected by the runner".`)}>
          {picked.length === acs.length ? `Run all ${acs.length} criteria` : `Run ${picked.length} of ${acs.length} criteria`}
        </Button>
        {changing ? <Button disabled={busy || !what.trim()} onClick={() => onChange(what.trim())}>Send the change</Button> : <Button disabled={busy} onClick={() => setChanging(true)}>Change them</Button>}
      </div>
    </div>
  );
}
