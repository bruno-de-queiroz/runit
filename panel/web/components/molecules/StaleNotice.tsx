import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { serverQuery } from "../../lib/queries";
import { Button } from "../atoms/Button";

// A page loaded before runit was restarted or updated runs old code (it may not follow a task any more): say so, and let the runner reload it.
export function StaleNotice() {
  const { data } = useQuery(serverQuery);
  const [loaded, setLoaded] = useState<string | null>(null);
  if (data && loaded === null) setLoaded(data);
  if (!data || loaded === null || data === loaded) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-3 border-b border-line bg-chip px-6 py-2 text-ink">
      runit was restarted or updated, so this page is out of date.
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </div>
  );
}
