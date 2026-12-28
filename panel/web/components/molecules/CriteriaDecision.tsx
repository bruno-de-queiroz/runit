import { useState, type ReactNode } from "react";
import type { Active } from "../../lib/types";
import { Button } from "../atoms/Button";
import { Input } from "../atoms/Input";

type Criteria = NonNullable<NonNullable<Active>["acs"]>;

// The decision on the criteria the agent extracted (the boxes are on the list above): run all of them, run the ticked ones, or say what to change. Nothing runs before this is answered.
export function CriteriaDecision({ acs, off, busy, onRun, onChange, extra, children }: { extra?: ReactNode; acs: Criteria; off: ReadonlySet<string>; busy: boolean; onRun: (answer: string) => void; onChange: (what: string) => void; children?: ReactNode }) {
  const [changing, setChanging] = useState(false);
  const [what, setWhat] = useState("");
  const picked = acs.filter((c) => !off.has(c.id));
  return (
    <div className="grid gap-3">
      {changing && <Input value={what} onChange={(e) => setWhat(e.target.value)} maxLength={300} placeholder="What should change?" />}
      {extra}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={busy || picked.length === 0}
          onClick={() => onRun(picked.length === acs.length ? "Run these criteria" : `Run only these criteria: ${picked.map((c) => c.id).join(", ")}. Do not run the others; mark them NOT_RUN with the reason "not selected by the runner".`)}>
          {picked.length === acs.length ? `Run all ${acs.length} criteria` : `Run ${picked.length} of ${acs.length} criteria`}
        </Button>
        {changing ? <Button disabled={busy || !what.trim()} onClick={() => onChange(what.trim())}>Send the change</Button> : <Button disabled={busy} onClick={() => setChanging(true)}>Change them</Button>}
        {children}
      </div>
    </div>
  );
}
