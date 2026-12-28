import { Input } from "../atoms/Input";
import { Field } from "./Field";

// An optional line to the agent, offered wherever it waits for the runner: it goes along with the answer (or the button) as one more message.
export function MessageBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Add a message for the agent" hint="Optional. Sent along with your answer.">
      <Input value={value} onChange={(e) => onChange(e.target.value)} maxLength={1000} placeholder="Anything the agent should know" />
    </Field>
  );
}
