import { useQuery } from "@tanstack/react-query";
import { RunningPanel } from "../components/organisms/RunningPanel";
import { runsQuery } from "../lib/queries";

export function RunningPage() {
  const { data } = useQuery(runsQuery);
  return <RunningPanel known={(key) => !!data?.keys.some((t) => t.key === key)} />;
}
