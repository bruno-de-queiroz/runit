import { Link } from "@tanstack/react-router";
import { useForm, useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { cassetteMatchQuery, cassettesQuery } from "../../lib/queries";
import type { AgentTask, CassetteInfo, Settings } from "../../lib/types";
import { useDebounced } from "../../lib/useDebounced";
import { Button } from "../atoms/Button";
import { Checkbox } from "../atoms/Checkbox";
import { Input } from "../atoms/Input";
import { Select } from "../atoms/Select";
import { Text } from "../atoms/Text";
import { Field } from "../molecules/Field";

// What a play run starts from: the inputs the server keeps with the task (so any tab can send the next turn), and a host the runner allowed with this start.
export type PlayBase = NonNullable<AgentTask["inputs"]> & { allowHost?: true };
const AUTO = "__auto";
// The same rules the server applies (lib/agent/tasks.mjs), so a start it would refuse says why here instead.
const PLAIN = /^[\p{L}\p{N}][\p{L}\p{N} _.&()-]{0,59}$/u, KEY = /^\w[\w.-]*$/;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const list = (v: string) => v.split(",").map((t) => t.trim()).filter(Boolean);

const hostOf = (url: string) => { try { return new URL(url).hostname; } catch { return url; } };
// What the runner typed for a parameter (a name like "constructor" must not read the object's own methods).
const typed = (extra: Record<string, string>, name: string) => (Object.hasOwn(extra, name) ? extra[name] ?? "" : "");
const given = (extra: Record<string, string>, name: string) => typed(extra, name).trim();

// Before a play run starts: the three things every run has (the ticket, the environment, the journeys) and whatever the cassette that fits asks for.
// The cassette is the one the runner picks here, else the one that fits the environment's host; a tie must be picked. The server checks every value again.
export function PlayInputs({ ticketKey, settings, busy, cassette, onCassette, onStart }: { ticketKey?: string; settings: Settings | undefined; busy: boolean; cassette: string; onCassette: (name: string) => void; onStart: (base: PlayBase) => void }) {
  const { data: all } = useQuery(cassettesQuery);
  const form = useForm({
    defaultValues: { key: ticketKey ?? "", env: "", journeys: "", extra: {} as Record<string, string>, confirmHost: false },
    onSubmit: ({ value }) => {
      const params = Object.fromEntries(inputs.flatMap((d) => { const raw = given(value.extra, d.name); return raw ? [[d.name, d.list ? list(raw) : raw] as const] : []; }));
      onStart({ key: value.key.trim(), env: value.env.trim(), journeys: list(value.journeys), ...(cassette ? { cassette } : {}), ...(Object.keys(params).length ? { params } : {}), ...(value.confirmHost && match?.allowed === false ? { allowHost: true as const } : {}) });
    },
  });
  const values = useStore(form.store, (s) => s.values);
  const env = useDebounced(values.env.trim());
  const { data: match, isError: matchFailed } = useQuery(cassetteMatchQuery(env, cassette));
  const chosen: CassetteInfo | undefined = cassette ? all?.find((c) => c.name === cassette) : match?.kind === "one" ? match.cassettes[0] : undefined;
  const inputs = chosen?.inputs ?? [];
  // The cassette for this start, read once from the match: what its field says and whether that stops the start (a host never to test wins, as on the server).
  const settled = !cassette && match?.kind;
  const fit: { note: string; stops?: true } = match?.kind === "never" ? { note: "This host must never be tested", stops: true }
    : cassette ? (chosen ? { note: `Chosen up front: ${chosen.name}` } : { note: "That cassette is not available", stops: true })
    : settled === "one" ? { note: `Matched by the environment: ${chosen?.name ?? ""}` }
    : settled === "tie" ? { note: `Several cassettes fit this environment (${match?.cassettes.map((c) => c.name).join(", ")}): choose one`, stops: true }
    : settled === "none" ? { note: "No cassette fits this environment: the run goes on without one" }
    : { note: "Matched by the environment once it is filled in" };
  const missing = inputs.some((d) => d.required && d.default === undefined && !given(values.extra, d.name));
  const journeys = list(values.journeys), envText = values.env.trim();
  const problem = (() => {
    if (!values.key.trim()) return "Give the ticket key.";
    if (!KEY.test(values.key.trim())) return "That is not a ticket key.";
    if (!/^https?:\/\//.test(envText)) return "Give the environment as an address that starts with https://.";
    if (matchFailed) return "The environment could not be checked. Try again in a moment.";
    if (match?.allowed === false && !values.confirmHost) return "Confirm that this is a test environment to allow it.";
    if (fit.stops) return `${fit.note}.`;
    if (!journeys.length) return "Give at least one journey.";
    if (journeys.length > 6 || journeys.some((j) => j.length > 32 || !PLAIN.test(j))) return "Journeys are short plain names (letters, digits and spaces, at most 32 characters, at most 6).";
    if (new Set(journeys.map(slug)).size !== journeys.length) return "Each journey needs its own name.";
    const bad = inputs.find((d) => { const raw = given(values.extra, d.name); return raw && (d.list ? list(raw) : [raw]).some((x) => !PLAIN.test(x)); });
    if (bad) return `${bad.label} must be short plain text (letters, digits, spaces and . _ & ( ) -).`;
    const many = inputs.find((d) => d.list && list(given(values.extra, d.name)).length > 1 && list(given(values.extra, d.name)).length !== journeys.length);
    if (many) return `${many.label}: give one value for all the journeys, or one for each.`;
    if (missing) return "Fill in the required parameters.";
    return "";
  })();
  const text = (name: "key" | "env" | "journeys", label: string, hint: string, placeholder?: string) => (
    <form.Field name={name}>{(f) => <Field layout="row" name={name} label={label} hint={hint}><Input value={f.state.value} placeholder={placeholder} maxLength={300} spellCheck={false} disabled={name === "key" && !!ticketKey} onChange={(e) => f.handleChange(e.target.value)} /></Field>}</form.Field>
  );
  return (
    <form className="grid gap-1" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void form.handleSubmit(); }}>
      <div className="divide-y divide-line">
        {text("key", "Ticket", "The ticket key", "e.g. ABC-123")}
        {text("env", "Environment", "The test environment to open", "https://")}
        {match?.allowed === false && (
          <form.Field name="confirmHost">{(f) => (
            <Field layout="row" label="Allow this host" hint="runit only runs against hosts you allowed">
              <label className="flex items-start gap-2"><Checkbox label="This is a test environment" checked={f.state.value} onChange={f.handleChange} />
                <Text>This is a test environment (never production or real customer data). Allow <b>{hostOf(envText)}</b> from now on.</Text></label>
            </Field>
          )}</form.Field>
        )}
        <Field layout="row" label="Cassette" hint={fit.note}>
          <Select label="Cassette" value={cassette || AUTO} onChange={(v) => onCassette(v === AUTO ? "" : v)}
            options={[{ value: AUTO, label: "Match by the environment" }, ...(all ?? []).filter((c) => c.valid).map((c) => ({ value: c.name, label: c.version !== null ? `${c.name} v${c.version}` : c.name }))]} />
        </Field>
        {text("journeys", "Journeys", "One or more, separated by commas. Each journey is one run", "e.g. Store manager, Viewer")}
        <form.Field name="extra">{(f) => inputs.map((d) => (
          <Field key={`${chosen?.name}.${d.name}`} layout="row" name={d.name} label={d.list && d.plural ? d.plural : d.label} hint={[d.hint, d.list ? "One or more, separated by commas" : "", d.required && d.default === undefined ? "Required" : d.default ? `Optional. Default ${d.default}` : "Optional"].filter(Boolean).join(". ")}>
            <Input value={typed(f.state.value, d.name)} placeholder={d.default} maxLength={300} spellCheck={false} onChange={(e) => f.handleChange({ ...f.state.value, [d.name]: e.target.value })} />
          </Field>
        ))}</form.Field>
      </div>
      <Text tone="small" className="pt-2">This is a dry run: nothing is uploaded, posted or reassigned, and the ticket is only read. A Chrome window opens on this machine. The agent runs with {settings?.model ?? "the configured model"} and each turn stops at ${settings?.playBudget ?? "…"} (a run takes several turns); change both in <Link to="/settings" className="font-medium">Settings</Link>.</Text>
      <div className="pt-3"><Button variant="primary" type="submit" disabled={busy || !!problem} busy={busy} busyLabel="Starting…">Start the dry run</Button>{problem && values.key.trim() && envText && <Text tone="small" className="pt-2" role="status">{problem}</Text>}</div>
    </form>
  );
}
