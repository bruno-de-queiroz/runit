import type { ReactNode } from "react";
import { Text } from "../atoms/Text";

// A titled block with an optional count; the one wrapper for every group on the detail page.
export function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return <section className="grid grid-cols-[minmax(0,1fr)] gap-2"><Text as="h3" tone="heading">{title}{count !== undefined && <Text as="span" tone="small" className="ml-2 tabular-nums">{count}</Text>}</Text>{children}</section>;
}
