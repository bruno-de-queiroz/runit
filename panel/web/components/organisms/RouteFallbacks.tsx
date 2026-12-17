import { Link, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "../atoms/Button";
import { EmptyState } from "../molecules/EmptyState";

const home = <Link to="/">Back to the tickets</Link>;

// For an address no page answers to.
export function NotFound() {
  return <EmptyState title="Page not found" action={home}>Nothing exists at this address. Check the link for a typo or an older version.</EmptyState>;
}

// For a page that failed to draw. The message is shown as is; the details are in the browser console.
export function RouteError({ error, reset }: ErrorComponentProps) {
  return (
    <EmptyState title="Something went wrong" action={<div className="flex items-center gap-4"><Button onClick={reset}>Try again</Button>{home}</div>}>
      {error instanceof Error && error.message ? error.message : "This page failed to load."}
    </EmptyState>
  );
}
