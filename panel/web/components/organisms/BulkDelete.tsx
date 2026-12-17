import { useState } from "react";
import type { Ticket } from "../../lib/runs";
import { Button } from "../atoms/Button";
import { DeleteDialog } from "./DeleteDialog";

// The Delete of the list: opens the delete window for the picked tickets.
export function BulkDelete({ tickets, onDone }: { tickets: Ticket[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return <><Button variant="dangerQuiet" onClick={() => setOpen(true)}>Delete</Button><DeleteDialog open={open} onClose={() => setOpen(false)} tickets={tickets} onDone={onDone} /></>;
}
