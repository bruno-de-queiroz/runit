import { useRef, useState } from "react";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { baseName, remoteHref, type Run } from "../../lib/runs";
import { Icon } from "../atoms/Icon";
import { Text } from "../atoms/Text";

// The screenshots of a criterion or question: a thumbnail opens it large. One held only remotely says where; one that is gone says so.
export function Screenshots({ run, names }: { run: Run; names: (string | null | undefined)[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const last = useRef<string | null>(null); // the dialog animates out after `open` clears: keep the picture until it is gone
  if (open) last.current = open;
  const list = [...new Set(names.filter((n): n is string => !!n))];
  if (!list.length) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {list.map((n) => {
          const id = run.shots[n], file = baseName(n);
          if (id?.startsWith("r:")) { const href = remoteHref(run, id); return <Text key={n} tone="small">Screenshot {file} is held remotely: {href ? <a href={href} target="_blank" rel="noopener">open ↗</a> : "no link recorded"}</Text>; }
          if (!id) return <Text key={n} tone="small">Screenshot {file} is not on this machine.</Text>;
          return <button key={n} type="button" aria-label={`Open screenshot ${file}`} title={file} onClick={() => setOpen(id)} className="cursor-zoom-in overflow-hidden rounded-lg border border-line bg-bg p-0"><img loading="lazy" src={`/media/${id}`} alt="" className="block h-20 w-32 object-cover" /></button>;
        })}
      </div>
      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }}>
        <DialogBackdrop className="fixed inset-0 z-40 bg-black/70" />
        <DialogContent className="fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2">
          <DialogTitle className="sr-only">Screenshot</DialogTitle>
          {last.current && <img src={`/media/${last.current}`} alt="" className="max-h-[90vh] max-w-[94vw] rounded-lg" />}
          <DialogClose aria-label="Close" className="absolute top-2 right-2 grid size-9 cursor-pointer place-items-center rounded-full border border-line bg-surface"><Icon name="close" /></DialogClose>
        </DialogContent>
      </Dialog>
    </>
  );
}
