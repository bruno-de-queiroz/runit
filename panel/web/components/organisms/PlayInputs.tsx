import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { cassettesQuery } from "../../lib/queries";
import type { Settings } from "../../lib/types";
import { Button } from "../atoms/Button";
import { Input } from "../atoms/Input";
import { Text } from "../atoms/Text";
import { Field } from "../molecules/Field";

export type PlayBase = { key: string; env: string; teams: string[]; project?: string; locale?: string };

// Before a play run starts: what it needs to know. The server checks every value again (the host must be on the allowed list); this only says what is missing.
export function PlayInputs({ ticketKey, settings, busy, onStart }: { ticketKey?: string; settings: Settings | undefined; busy: boolean; onStart: (base: PlayBase) => void }) {
  const form = useForm({
    defaultValues: { key: ticketKey ?? "", env: "", project: "", teams: "", locale: "" },
    onSubmit: ({ value }) => onStart({ key: value.key.trim(), env: value.env.trim(), teams: value.teams.split(",").map((t) => t.trim()).filter(Boolean), ...(value.project.trim() ? { project: value.project.trim() } : {}), ...(value.locale.trim() ? { locale: value.locale.trim() } : {}) }),
  });
  const { data: cassettes } = useQuery(cassettesQuery);
  const text = (name: "key" | "env" | "project" | "teams" | "locale", label: string, hint: string, placeholder?: string) => (
    <form.Field name={name}>{(f) => <Field layout="row" name={name} label={label} hint={hint}><Input value={f.state.value} placeholder={placeholder} maxLength={300} spellCheck={false} disabled={name === "key" && !!ticketKey} onChange={(e) => f.handleChange(e.target.value)} /></Field>}</form.Field>
  );
  return (
    <form className="grid gap-1" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void form.handleSubmit(); }}>
      <div className="divide-y divide-line">
        {text("key", "Ticket", "The ticket key", "ABC-123")}
        {text("env", "Environment", settings && !settings.allowedHosts.length ? "No test environment is allowed yet: add one with /runit:setup first" : "The test environment to open", "https://")}
        <Field layout="row" label="Cassettes" hint="Read only. The one whose hosts fit the environment is used; without one the run goes on generically">
          {cassettes?.length
            ? <ul className="m-0 grid list-none gap-1.5 p-0">{cassettes.map((c) => <li key={`${c.origin}${c.name}`} className="grid gap-0.5"><span><span className="font-mono">{c.name}</span>{c.version !== null && <Text as="span" tone="small"> v{c.version}</Text>}<Text as="span" tone="small"> · {c.origin}{c.valid ? "" : " · not valid, it will not be used"}</Text></span>{c.hosts.length > 0 && <Text tone="small" className="truncate" title={c.hosts.join(", ")}>{c.hosts.join(", ")}</Text>}</li>)}</ul>
            : <Text tone="muted">{cassettes ? "None yet. Add a source or record one first." : "…"}</Text>}
        </Field>
        {text("teams", "Teams", "One or more, separated by commas. Each team is one user journey", "Admin, Viewer")}
        {text("project", "Project", "Optional. The agent asks if it needs it")}
        {text("locale", "Locale", `Optional. Default ${settings?.locale ?? "en"}`)}
      </div>
      <Text tone="small" className="pt-2">This is a dry run: nothing is uploaded, posted or reassigned, and the ticket is only read. A Chrome window opens on this machine. The agent runs with {settings?.model ?? "the configured model"} and stops at ${settings?.playBudget ?? "…"}; change both in Settings.</Text>
      <form.Subscribe selector={(s) => s.values}>
        {(v) => <div className="pt-3"><Button variant="primary" type="submit" disabled={busy || !v.key.trim() || !/^https?:\/\//.test(v.env.trim()) || !v.teams.split(",").some((t) => t.trim())}>{busy ? "Starting…" : "Start the dry run"}</Button></div>}
      </form.Subscribe>
    </form>
  );
}
