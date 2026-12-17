import type { ReactNode } from "react";
import { Button } from "../atoms/Button";
import { Text } from "../atoms/Text";
import { Modal } from "./Modal";

// Ask before something that cannot be undone. The action is danger-coloured; the error of a failed attempt stays in the window.
export function Confirm({ open, onClose, title, children, confirmLabel, onConfirm, pending, error }: { open: boolean; onClose: () => void; title: string; children: ReactNode; confirmLabel: string; onConfirm: () => void; pending?: boolean; error?: string }) {
  return (
    <Modal open={open} onClose={onClose} title={title} actions={<Button variant="danger" disabled={pending} onClick={onConfirm}>{pending ? "Working…" : confirmLabel}</Button>}>
      <Text>{children}</Text>{error && <Text tone="error" role="alert">{error}</Text>}
    </Modal>
  );
}
