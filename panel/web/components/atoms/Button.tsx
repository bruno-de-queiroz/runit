import type { ComponentProps, ReactNode } from "react";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { cx } from "../../lib/cx";

const BASE = "inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-full border font-medium disabled:cursor-not-allowed disabled:opacity-45";
export const BUTTON_VARIANTS = {
  default: "border-line bg-surface text-ink hover:bg-hover",
  primary: "border-action bg-action text-on-action hover:opacity-90 disabled:border-line disabled:bg-chip disabled:text-mute disabled:opacity-100",
  danger: "border-fail bg-fail text-surface hover:opacity-90 disabled:border-line disabled:bg-chip disabled:text-mute disabled:opacity-100",
  dangerQuiet: "border-line bg-surface text-fail hover:bg-hover",
  text: "border-transparent bg-transparent text-ink hover:bg-hover",
} as const;
export type ButtonVariant = keyof typeof BUTTON_VARIANTS;

type Common = { variant?: ButtonVariant; icon?: boolean; children?: ReactNode };

// A button, or a link that looks like one when it has an href.
export function Button({ variant = "default", icon, className, ...rest }: Common & Omit<ComponentProps<typeof SdkButton>, "children" | "className"> & { className?: string; onClick?: () => void; children?: ReactNode }) {
  return <SdkButton className={cx(BASE, BUTTON_VARIANTS[variant], icon ? "w-9 shrink-0" : "px-4", className)} {...rest} />;
}

export const buttonClass = (variant: ButtonVariant = "default") => cx(BASE, BUTTON_VARIANTS[variant], "px-4", "hover:no-underline");

export function LinkButton({ variant = "default", icon, className, ...rest }: Common & ComponentProps<"a">) {
  return <a className={cx(BASE, BUTTON_VARIANTS[variant], icon ? "w-9 shrink-0" : "px-4", "hover:no-underline", className)} {...rest} />;
}
