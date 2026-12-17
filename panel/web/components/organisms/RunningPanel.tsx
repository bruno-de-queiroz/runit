import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { activeQuery } from "../../lib/queries";
import { minsSince, plural, when } from "../../lib/format";
import { STEPS } from "../../lib/types";
import { Badge } from "../atoms/Badge";
import { Logo } from "../atoms/Logo";
import { Text } from "../atoms/Text";
import { Facts } from "../molecules/Facts";
import { Steps } from "../molecules/Steps";

// "In progress": what is running, where it is, and what each phase does. It redraws on every poll of /api/active.
export function RunningPanel({ known }: { known: (key: string) => boolean }) {
  const { data: a, isPending } = useQuery(activeQuery);
  if (isPending) return null; // never flash "nothing is running" before the first answer
  const at = a ? STEPS.findIndex((s) => s.id === a.phase) : -1;
  const ticket = a && (known(a.key) ? <Link to="/$key" params={{ key: a.key }}>{a.key}</Link> : a.key);
  const groups = a?.acs ? [...new Set(a.acs.map((c) => c.team ?? ""))] : [];
  return (
    <div className="mx-auto grid max-w-3xl gap-5 py-6">
      <Logo size={96} />
      <Text as="h2" tone="title">{a ? "In progress" : "Nothing is running"}</Text>
      <Text tone="muted">{a ? "An agent is testing this ticket in the browser right now. The results appear in the ticket when the run ends; this page updates by itself." : <>No run is active on this machine. Start one in a Claude Code session with <code className="font-mono">/runit:play &lt;KEY&gt;</code> and it shows up here.</>}</Text>
      <Steps steps={STEPS} at={at} />
      {a && <>
        <Facts items={[["Ticket", <>{ticket}{a.title && ` · ${a.title}`}</>], ["Team", a.team], ["Project", a.project], ["Environment", a.env], ["Locale", a.locale], ["Run", a.runId], ["Started", `${when(a.startedAt)} · ${minsSince(a.startedAt)} min ago`]]} />
        {groups.length > 0 && <section className="grid gap-2"><Text as="h3" tone="heading">Acceptance criteria <Text as="span" tone="small">{plural(a.acs?.length ?? 0, "criterion", "criteria")}</Text></Text>
          {groups.map((g) => <div key={g} className="grid gap-1.5">{g && <Text as="h4" tone="label">{g}</Text>}
            <ul className="m-0 grid list-none gap-1.5 p-0">{a.acs?.filter((c) => (c.team ?? "") === g).map((c) => <li key={`${g}${c.id}`} className="flex items-start gap-2"><Badge status={c.status ?? "NOT_RUN"} label="" /><span className="font-mono text-mute">{c.id}</span><span>{c.text}{typeof c.confidence === "number" && <Text as="span" tone="small" title="How sure the agent is that this is an acceptance criterion"> · confidence {c.confidence}</Text>}</span></li>)}</ul></div>)}
        </section>}
        <Text tone="small">A run that stops reporting for two hours is treated as ended, so a crashed run does not stay here forever.</Text>
      </>}
    </div>
  );
}
