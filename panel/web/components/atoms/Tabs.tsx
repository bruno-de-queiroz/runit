import type { ReactNode } from "react";
import { cx } from "../../lib/cx";
import { Tabs as Root, TabsList, TabsTab } from "@ui-sdk/react/tabs";

// A row of tabs that only choose (the content is the page's, keyed by the chosen value), e.g. the journeys of a run.
export function Tabs({ value, onChange, label, items, fill }: { value: string; onChange: (v: string) => void; label: string; items: { value: string; content: ReactNode; title?: string }[]; fill?: boolean }) {
  return (
    <Root value={value} onValueChange={(v) => { if (v) onChange(v); }}>
      <TabsList aria-label={label} className={cx("flex flex-wrap", "gap-1 border-b border-line")}>
        {items.map((i) => <TabsTab key={i.value} value={i.value} title={i.title} className={cx(fill && "min-w-0 max-w-64", "-mb-px inline-flex h-10 cursor-pointer items-center gap-2 border-b-2 border-transparent px-3 data-selected:border-action data-selected:font-medium")}>{i.content}</TabsTab>)}
      </TabsList>
    </Root>
  );
}
