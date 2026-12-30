import type { ReactNode } from "react";

// The narrow centred column of a page that is read top to bottom (In progress, Play).
export function PageColumn({ children }: { children: ReactNode }) {
  return <div className="mx-auto grid max-w-3xl gap-5 py-6">{children}</div>;
}
