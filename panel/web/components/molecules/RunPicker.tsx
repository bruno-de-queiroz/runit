import { useState } from "react";
import type { AgentAnswer } from "../../lib/types";
import { Button } from "../atoms/Button";
import { LABEL } from "../atoms/StatusGlyph";
import { Select } from "../atoms/Select";
import { when } from "../../lib/format";
import { Field } from "./Field";


// The folder holds several runs: one select (date, result, id; newest first) with "All" last. Nothing starts until one is chosen.
export function RunPicker({ choose, onPick }: { choose: NonNullable<AgentAnswer["choose"]>; onPick: (runs: string[]) => void }) {
  const [value, setValue] = useState("");
  const { runs, info = {} } = choose;
  const options = [...runs.map((id) => { const i = info[id]; return { value: id, label: i?.startedAt ? `${when(i.startedAt)} · ${LABEL[i.status]} · ${id}` : id }; }), ...(runs.length > 1 ? [{ value: "*", label: `All ${runs.length} runs` }] : [])];
  return (
    <Field label="Which run?">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1"><Select label="Which run to import" options={options} value={value} onChange={setValue} placeholder="Choose a run…" /></div>
        <Button variant="primary" disabled={!value} onClick={() => onPick(value === "*" ? runs : [value])}>Import</Button>
      </div>
    </Field>
  );
}
