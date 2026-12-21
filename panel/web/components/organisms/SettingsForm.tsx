import { useState } from "react";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { SETTINGS, type SettingField } from "../../lib/settingsSpec";
import { Settings } from "../../lib/types";
import { Button } from "../atoms/Button";
import { Input } from "../atoms/Input";
import { Text } from "../atoms/Text";
import { Field } from "../molecules/Field";

const asText = (v: string | number) => String(v);

// Every setting as a row of label, hint and control, in the sections of lib/settingsSpec.ts. Only what changed is sent; the server names the field it refuses.
export function SettingsForm({ saved }: { saved: Settings }) {
  const qc = useQueryClient();
  const [bad, setBad] = useState<{ field: string; message: string } | null>(null);
  const [note, setNote] = useState("");
  const all = SETTINGS.flatMap((s) => s.fields);
  const start = Object.fromEntries(all.map((f) => [f.name, asText(saved[f.name])])) as Record<SettingField["name"], string>;
  const save = useMutation({
    mutationFn: (patch: Record<string, string>) => api<{ settings: unknown }>("/api/settings", { method: "PUT", body: patch }),
    onSuccess: (d) => { qc.setQueryData(["settings"], Settings.parse(d.settings)); setNote("Saved."); },
    onError: (e) => { if (e instanceof ApiError && e.field) { setBad({ field: e.field, message: e.message }); setNote("Not saved: fix the field marked below."); } else setNote(e.message); },
  });
  const form = useForm({
    defaultValues: start,
    onSubmit: ({ value }) => { setBad(null); save.mutate(Object.fromEntries(all.filter((f) => value[f.name] !== start[f.name]).map((f) => [f.name, value[f.name]]))); },
  });
  return (
    <form className="grid gap-2" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void form.handleSubmit(); }}>
      <Text as="h2" tone="title">Settings</Text>
      {SETTINGS.map((section) => (
        <section key={section.title} className="border-t border-line py-2">
          <Text as="h3" tone="muted" className="pt-2 text-sm font-medium">{section.title}</Text>
          <div className="divide-y divide-line">
            {section.fields.map((f) => (
              <form.Field key={f.name} name={f.name}>
                {(field) => (
                  <Field layout="row" name={f.name} label={f.label} hint={f.hint(saved)} error={bad?.field === f.name ? bad.message : undefined}>
                    <Input value={field.state.value} prefix={f.money ? "$" : undefined} maxLength={f.maxLength} spellCheck={false} inputMode={f.money ? "decimal" : undefined} invalid={bad?.field === f.name}
                      onChange={(e) => { field.handleChange(e.target.value); setBad(null); setNote(""); }} />
                  </Field>
                )}
              </form.Field>
            ))}
          </div>
          {section.footer && <Text tone="small" className="pt-2">{section.footer(saved)}</Text>}
        </section>
      ))}
      <form.Subscribe selector={(s) => s.values}>
        {(values) => {
          const dirty = all.some((f) => values[f.name] !== start[f.name]);
          return (
            <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-line bg-bg py-3">
              <Text tone="muted" role="status" className="mr-auto">{save.isPending ? "Saving…" : note}</Text>
              <Button disabled={!dirty} onClick={() => { form.reset(); setBad(null); setNote(""); }}>Reset</Button>
              <Button variant="primary" type="submit" disabled={!dirty || save.isPending}>Save</Button>
            </div>
          );
        }}
      </form.Subscribe>
    </form>
  );
}
