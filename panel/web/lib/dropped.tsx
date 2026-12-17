import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { readTags, ticketFromTags } from "./clipTags";
import type { Ticket } from "./runs";

type Dropped = { ticket: Ticket | null; open: (file: File) => Promise<Ticket> };
const DroppedContext = createContext<Dropped>({ ticket: null, open: () => Promise.reject(new Error("not ready")) });

// The clip the user dropped on the page, read from its own tags. One at a time; opening another frees the file of the last one.
export function DroppedProvider({ children }: { children: ReactNode }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const url = useRef<string | undefined>(undefined);
  const open = useCallback(async (file: File) => {
    if (!/\.webm$/i.test(file.name) && file.type !== "video/webm") throw new Error("Drop a .webm clip.");
    const next = ticketFromTags(await readTags(file), file);
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = next.runs[0]?.clips[0]?.url;
    setTicket(next);
    return next;
  }, []);
  return <DroppedContext value={useMemo(() => ({ ticket, open }), [ticket, open])}>{children}</DroppedContext>;
}

export const useDropped = () => useContext(DroppedContext);
