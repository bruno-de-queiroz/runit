import type { ReactNode } from "react";

// Label and value pairs; pairs without a value are left out.
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1.5">
      {items.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-mute">{k}</dt><dd className="m-0 break-words">{v}</dd></div>)}
    </dl>
  );
}
