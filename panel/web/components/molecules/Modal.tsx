import type { ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Button } from "../atoms/Button";

// A window over the page: title, one sentence of what it is for, the body, and the actions at the bottom (Close is always there).
export function Modal({ open, onClose, title, description, children, actions }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogBackdrop className="fixed inset-0 z-40 bg-black/50" />
      <DialogContent className="fixed top-1/2 left-1/2 z-50 grid max-h-[90vh] w-[min(40rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-x-hidden overflow-y-auto rounded-2xl [scrollbar-gutter:stable] border border-line bg-surface p-6 shadow-xl">
        <DialogTitle className="m-0 text-base font-medium">{title}</DialogTitle>
        {description && <DialogDescription className="m-0 text-mute">{description}</DialogDescription>}
        {children}
        <div className="flex items-center justify-end gap-3 pt-1">{actions}<DialogClose render={<Button />}>Close</DialogClose></div>
      </DialogContent>
    </Dialog>
  );
}
