import type { ReactNode } from "react";
import { Field as SdkField, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Text } from "../atoms/Text";

// A control with its visible label, hint and error. The control (an Input, a Select...) goes inside; the SDK wires id, for and aria-describedby.
// layout "row" puts label and hint on the left and the control on the right (settings); "stack" puts them above (dialogs).
export function Field({ label, hint, error, layout = "stack", name, children }: { label: string; hint?: ReactNode; error?: string; layout?: "row" | "stack"; name?: string; children: ReactNode }) {
  const row = layout === "row";
  return (
    <SdkField name={name} invalid={!!error} className={row ? "grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "grid grid-cols-[minmax(0,1fr)] gap-2"}>
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-1">
        <FieldLabel className="font-medium">{label}</FieldLabel>
        {hint && <FieldDescription className="text-xs text-mute">{hint}</FieldDescription>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-2">
        {children}
        {error && <FieldError match className="m-0 text-fail" role="alert"><Text tone="error" as="span">{error.charAt(0).toUpperCase() + error.slice(1)}</Text></FieldError>}
      </div>
    </SdkField>
  );
}
