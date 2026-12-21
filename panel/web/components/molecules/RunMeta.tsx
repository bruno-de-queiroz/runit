import { Link } from "@tanstack/react-router";
import { minsSince, when } from "../../lib/format";
import type { Active } from "../../lib/types";
import { Text } from "../atoms/Text";

// Who and where a run is, in two lines instead of a table: the ticket and its title, then journey, what the cassette asked for, run and when it started; the environment last.
export function RunMeta({ a, known }: { a: NonNullable<Active>; known: (key: string) => boolean }) {
  const rest = [a.journey, ...(a.params ?? []).map((p) => p.value), a.runId, `started ${when(a.startedAt)} · ${minsSince(a.startedAt)} min ago`].filter(Boolean).join(" · ");
  return (
    <div className="grid gap-1">
      <p className="m-0">{known(a.key) ? <Link to="/$key" params={{ key: a.key }}>{a.key}</Link> : a.key}{a.title && ` · ${a.title}`}</p>
      <Text tone="muted">{rest}</Text>
      {a.env && <Text tone="small" className="truncate font-mono" title={a.env}>{a.env}</Text>}
    </div>
  );
}
