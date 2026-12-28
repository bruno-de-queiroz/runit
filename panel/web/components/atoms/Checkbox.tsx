import { Checkbox as SdkCheckbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Icon } from "./Icon";

// checked is true, false or "indeterminate" (some of a group). The box is drawn here so it matches in every browser.
export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean | "indeterminate"; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <SdkCheckbox aria-label={label} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)}
      className="inline-grid size-4 cursor-pointer place-items-center rounded border border-line bg-bg text-surface data-checked:border-ink data-checked:bg-ink data-indeterminate:border-ink data-indeterminate:bg-ink disabled:opacity-45">
      <CheckboxIndicator><Icon name={checked === "indeterminate" ? "dash" : "tick"} className="size-3" /></CheckboxIndicator>
    </SdkCheckbox>
  );
}
