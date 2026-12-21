import type { ReactNode } from "react";

// One choice of a few. The label and a line of help sit beside the dot; the group around it is a fieldset with a legend.
export function Radio({ name, value, checked, onChange, label, help }: { name: string; value: string; checked: boolean; onChange: (v: string) => void; label: string; help?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 has-checked:border-ink">
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="mt-1 size-4 flex-none cursor-pointer accent-ink" />
      <span className="grid gap-0.5"><b className="font-medium">{label}</b>{help && <span className="text-mute">{help}</span>}</span>
    </label>
  );
}
