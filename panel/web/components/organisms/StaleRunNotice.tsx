import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { activeQuery } from "../../lib/queries";
import type { Active } from "../../lib/types";
import { Button } from "../atoms/Button";
import { Notice } from "../molecules/Notice";

// A run left unfinished (lib/active.ts isStale): says so and offers to discard it, so it stops blocking new runs and stops showing as in progress.
export function StaleRunNotice({ a }: { a: NonNullable<Active> }) {
  const qc = useQueryClient();
  const discard = useMutation({ mutationFn: () => api("/api/agent/marker", { method: "DELETE" }), onSuccess: () => void qc.invalidateQueries({ queryKey: activeQuery.queryKey }) });
  return (
    <>
      <Notice tone="wait" title={`A run of ${a.key} was left unfinished`} detail="Nothing on this dashboard is running it any more, and it has not moved for a while. Discard it to start a new run." action={<Button variant="danger" disabled={discard.isPending} onClick={() => discard.mutate()}>Discard it</Button>} />
      {discard.error && <Notice tone="bad" title="Could not discard it" detail={discard.error.message} />}
    </>
  );
}
