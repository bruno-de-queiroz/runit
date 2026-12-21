import { Select as Root, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import type { ReactNode } from "react";
import { Icon } from "./Icon";

export type Option = { value: string; label: string; icon?: ReactNode };

// Pick one of a list. The label is for assistive technology; show a visible one with a Field.
export function Select({ options, value, onChange, placeholder, label, disabled }: {
  options: readonly Option[]; value: string; onChange: (value: string) => void; placeholder?: string; label: string; disabled?: boolean;
}) {
  return (
    <Root value={value} onValueChange={(v) => onChange(v ?? "")} placeholder={placeholder} disabled={disabled}>
      <SelectTrigger aria-label={label} className="flex h-9 w-full items-center justify-between gap-2 rounded-full border border-line bg-surface px-4 text-left disabled:opacity-45">
        {options.find((o) => o.value === value)?.icon}<SelectValue className="min-w-0 flex-1 truncate" /><Icon name="chevron" className="size-4 shrink-0 text-mute" />
      </SelectTrigger>
      <SelectContent className="z-50 max-h-72 min-w-(--trigger-width) overflow-auto rounded-xl border border-line bg-surface p-1 shadow-lg">
        {options.map((o) => <SelectItem key={o.value} value={o.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 data-highlighted:bg-hover data-selected:font-semibold">{o.icon}{o.label}</SelectItem>)}
      </SelectContent>
    </Root>
  );
}
