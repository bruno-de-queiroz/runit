import type { ComponentProps } from "react";
import { Input as SdkInput } from "@ui-sdk/react/input";
import { cx } from "../../lib/cx";

// A line of text, optionally with a fixed prefix such as "$". `invalid` marks it for the user and for assistive technology; the message is the Field's.
export function Input({ invalid, prefix, className, ...rest }: Omit<ComponentProps<typeof SdkInput>, "className" | "prefix"> & { invalid?: boolean; prefix?: string; className?: string }) {
  const input = <SdkInput aria-invalid={invalid || undefined} className={cx("h-9 w-full rounded-lg border bg-bg px-3 text-ink placeholder:text-mute", prefix && "pl-7", invalid ? "border-fail" : "border-line", className)} {...rest} />;
  return prefix ? <span className="relative block"><span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-mute">{prefix}</span>{input}</span> : input;
}
