import type { ComponentProps, ReactNode } from "react";
import { createLink } from "@tanstack/react-router";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { cx } from "../../lib/cx";

const BASE = "inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-full border font-medium disabled:cursor-not-allowed disabled:opacity-45";
const BUTTON_VARIANTS = {
  default: "border-line bg-surface text-ink hover:bg-hover",
  primary: "border-action bg-action text-on-action hover:opacity-90 disabled:border-line disabled:bg-chip disabled:text-mute disabled:opacity-100",
  danger: "border-fail bg-fail text-surface hover:opacity-90 disabled:border-line disabled:bg-chip disabled:text-mute disabled:opacity-100",
  dangerQuiet: "border-line bg-surface text-fail hover:bg-hover",
  text: "border-transparent bg-transparent text-ink hover:bg-hover",
} as const;
type ButtonVariant = keyof typeof BUTTON_VARIANTS;

type Common = { variant?: ButtonVariant; icon?: boolean; children?: ReactNode };

// A button. With `busyLabel` it says that instead while `busy`, and both labels share one cell so the button keeps its width ("Delete", then "Working…").
export function Button({ variant = "default", icon, className, busy = false, busyLabel, children, ...rest }: Common & Omit<ComponentProps<typeof SdkButton>, "children" | "className"> & { className?: string; onClick?: () => void; busy?: boolean; busyLabel?: string }) {
  return (
    <SdkButton className={cx(BASE, BUTTON_VARIANTS[variant], icon ? "w-9 shrink-0" : "px-4", className)} {...rest}>
      {busyLabel === undefined ? children : <span className="grid justify-items-center"><span className={cx("col-start-1 row-start-1", busy && "invisible")}>{children}</span><span className={cx("col-start-1 row-start-1", !busy && "invisible")}>{busyLabel}</span></span>}
    </SdkButton>
  );
}

// A link that looks like a button, for an address outside the app.
export function LinkButton({ variant = "default", icon, className, ...rest }: Common & ComponentProps<"a">) {
  return <a className={cx(BASE, BUTTON_VARIANTS[variant], icon ? "w-9 shrink-0" : "px-4", "hover:no-underline", className)} {...rest} />;
}
// The same look for a page of the app: the router follows it, and a modified click (a new tab or window) is left to the browser.
export const ButtonLink = createLink(LinkButton);
