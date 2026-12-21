import { useForm, useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { cassetteMatchQuery, cassettesQuery } from "../../lib/queries";
import type { CassetteInfo, Settings } from "../../lib/types";
import { useDebounced } from "../../lib/useDebounced";
import { Button } from "../atoms/Button";
import { Input } from "../atoms/Input";
import { Select } from "../atoms/Select";
import { Text } from "../atoms/Text";
import { Field } from "../molecules/Field";

export type PlayBase = { key: string; env: string; journeys: string[]; cassette?: string; params?: Record<string, string | string[]> };
const AUTO = "__auto";
const list = (v: string) => v.split(",").map((t) => t.trim()).filter(Boolean);

// What the runner typed for a parameter (a name like "constructor" must not read the object's own methods).
const given = (extra: Record<string, string>, name: string) => (Object.hasOwn(extra, name) ? extra[name] ?? "" : "").trim();

// Before a play run starts: the three things every run has (the ticket, the environment, the journeys) and whatever the cassette that fits asks for.
// The cassette is the one the runner picks here, else the one that fits the environment's host; a tie must be picked. The server checks every value again.
export function PlayInputs({ ticketKey, settings, busy, cassette, onCassette, onStart }: { ticketKey?: string; settings: Settings | undefined; busy: boolean; cassette: string; onCassette: (name: string) => void; onStart: (base: PlayBase) => void }) {
  const { data: all } = useQuery(cassettesQuery);
  const form = useForm({
    defaultValues: { key: ticketKey ?? "", env: "", journeys: "", extra: {} as Record<string, string> },
    onSubmit: ({ value }) => {
      const params = Object.fromEntries(inputs.flatMap((d) => { const raw = given(value.extra, d.name); return raw ? [[d.name, d.list ? list(raw) : raw] as const] : []; }));
      onStart({ key: value.key.trim(), env: value.env.trim(), journeys: list(value.journeys), ...(cassette ? { cassette } : {}), ...(Object.keys(params).length ? { params } : {}) });
    },
  });
  const values = useStore(form.store, (s) => s.values);
  const env = useDebounced(values.env.trim());
  const { data: match } = useQuery(cassetteMatchQuery(env, cassette));
  const chosen: CassetteInfo | undefined = cassette ? all?.find((c) => c.name === cassette) : match?.kind === "one" ? match.cassettes[0] : undefined;
  const inputs = chosen?.inputs ?? [];
  const settled = !cassette && match?.kind;
  const note = cassette ? (chosen ? `Chosen up front: ${chosen.name}` : "That cassette is not available") : settled === "one" ? `Matched by the environment: ${chosen?.name ?? ""}` : settled === "tie" ? `Several cassettes fit this environment (${match?.cassettes.map((c) => c.name).join(", ")}): choose one` : settled === "never" ? "This host must never be tested" : settled === "none" ? "No cassette fits this environment: the run goes on without one" : "Matched by the environment once it is filled in";
  const blocked = settled === "never" || settled === "tie" || (!!cassette && !chosen);
  const missing = inputs.some((d) => d.required && d.default === undefined && !given(values.extra, d.name));
  const text = (name: "key" | "env" | "journeys", label: string, hint: string, placeholder?: string) => (
    <form.Field name={name}>{(f) => <Field layout="row" name={name} label={label} hint={hint}><Input value={f.state.value} placeholder={placeholder} maxLength={300} spellCheck={false} disabled={name === "key" && !!ticketKey} onChange={(e) => f.handleChange(e.target.value)} /></Field>}</form.Field>
  );
  return (
    <form className="grid gap-1" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void form.handleSubmit(); }}>
      <div className="divide-y divide-line">
        {text("key", "Ticket", "The ticket key", "ABC-123")}
        {text("env", "Environment", settings && !settings.allowedHosts.length ? "No test environment is allowed yet: add one with /runit:setup first" : "The test environment to open", "https://")}
        <Field layout="row" label="Cassette" hint={note}>
          <Select label="Cassette" value={cassette || AUTO} onChange={(v) => onCassette(v === AUTO ? "" : v)}
            options={[{ value: AUTO, label: "Match by the environment" }, ...(all ?? []).filter((c) => c.valid).map((c) => ({ value: c.name, label: c.version !== null ? `${c.name} v${c.version}` : c.name }))]} />
        </Field>
        {text("journeys", "Journeys", "One or more, separated by commas. Each journey is one run", "Store manager, Viewer")}
        {inputs.map((d) => (
          <form.Field key={`${chosen?.name}.${d.name}`} name={`extra.${d.name}` as `extra.${string}`}>{(f) => (
            <Field layout="row" name={d.name} label={d.list && d.plural ? d.plural : d.label} hint={[d.hint, d.list ? "One or more, separated by commas" : "", d.required ? "Required" : d.default ? `Optional. Default ${d.default}` : "Optional"].filter(Boolean).join(". ")}>
              <Input value={String(f.state.value ?? "")} maxLength={300} spellCheck={false} onChange={(e) => f.handleChange(e.target.value as never)} />
            </Field>
          )}</form.Field>
        ))}
      </div>
      <Text tone="small" className="pt-2">This is a dry run: nothing is uploaded, posted or reassigned, and the ticket is only read. A Chrome window opens on this machine. The agent runs with {settings?.model ?? "the configured model"} and stops at ${settings?.playBudget ?? "…"}; change both in Settings.</Text>
      <div className="pt-3"><Button variant="primary" type="submit" disabled={busy || blocked || missing || !values.key.trim() || !/^https?:\/\//.test(values.env.trim()) || !list(values.journeys).length}>{busy ? "Starting…" : "Start the dry run"}</Button></div>
    </form>
  );
}
