import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { EmptyState } from "../components/molecules/EmptyState";
import { RunDetail } from "../components/organisms/RunDetail";
import { runsQuery } from "../lib/queries";

export function TicketPage() {
  const { key, run } = useParams({ strict: false }) as { key: string; run?: string };
  const { data, error } = useQuery(runsQuery);
  if (error) return <EmptyState title="Could not read the local runs">{error.message}</EmptyState>;
  if (!data) return null;
  const ticket = data.keys.find((t) => t.key === key);
  return ticket ? <RunDetail ticket={ticket} runId={run} /> : <EmptyState title="No such ticket" action={<Link to="/">Back to the tickets</Link>}>There is no ticket {key} in the local runs.</EmptyState>;
}
