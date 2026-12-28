import { useState, type ReactNode } from "react";
import type { AgentAnswer } from "../../lib/types";
import { Button } from "../atoms/Button";
import { Input } from "../atoms/Input";
import { Select } from "../atoms/Select";
import { Field } from "./Field";

// The agent needs answers: a select when it offered options, a line of text when it did not. Every question must be answered.
export function Questions({ questions, onAnswer, extra, children }: { extra?: ReactNode; questions: NonNullable<AgentAnswer["questions"]>; onAnswer: (answers: { id: string; answer: string }[]) => void; children?: ReactNode }) {
  const [given, setGiven] = useState<Record<string, string>>({});
  const ready = questions.every((q) => (given[q.id] ?? "").trim());
  return (
    <div className="grid gap-3">
      {questions.map((q) => (
        <Field key={q.id} label={q.text}>
          {q.options?.length
            ? <Select label={q.text} options={q.options.map((o) => ({ value: o, label: o }))} value={given[q.id] ?? ""} onChange={(v) => setGiven({ ...given, [q.id]: v })} placeholder="Choose…" />
            : <Input value={given[q.id] ?? ""} onChange={(e) => setGiven({ ...given, [q.id]: e.target.value })} maxLength={300} />}
        </Field>
      ))}
      {extra}
      <div className="flex flex-wrap items-center gap-2"><Button variant="primary" disabled={!ready} onClick={() => onAnswer(questions.map((q) => ({ id: q.id, answer: (given[q.id] ?? "").trim() })))}>Answer and continue</Button>{children}</div>
    </div>
  );
}
