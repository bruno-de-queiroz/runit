import { ORDER, type Counts } from "../../lib/runs";
import { Badge } from "../atoms/Badge";
import { Text } from "../atoms/Text";

// The verdicts of a ticket or run, worst first, each with its count.
export function Results({ counts }: { counts: Counts }) {
  const shown = ORDER.filter((s) => counts[s]);
  if (!shown.length) return <Text tone="muted" as="span">No verdicts</Text>;
  return <span className="flex flex-wrap gap-x-3.5 gap-y-1">{shown.map((s) => <Badge key={s} status={s} count={counts[s]} />)}</span>;
}
