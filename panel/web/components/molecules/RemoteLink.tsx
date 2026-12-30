import { remoteHref, type Run } from "../../lib/runs";

// Where a file held only remotely can be opened ("r:<name>" in the listing), or that no link was recorded for it.
export function RemoteLink({ run, id }: { run: Run; id: string }) {
  const href = remoteHref(run, id);
  return href ? <a href={href} target="_blank" rel="noopener">open ↗</a> : <>no link recorded</>;
}
