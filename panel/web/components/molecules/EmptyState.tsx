import type { ReactNode } from "react";
import { Text } from "../atoms/Text";

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div role="status" className="mx-auto grid max-w-md justify-items-center gap-3 py-16 text-center"><Text as="h2" tone="heading">{title}</Text>{children && <Text tone="muted">{children}</Text>}{action}</div>;
}
