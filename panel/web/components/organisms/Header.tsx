import { Link, useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import { Logo } from "../atoms/Logo";
import { Icon } from "../atoms/Icon";
import { Input } from "../atoms/Input";
import { LinkButton } from "../atoms/Button";
import { useState } from "react";
import { Button } from "../atoms/Button";
import { getTheme, nextTheme } from "../../lib/theme";
import { LiveLink } from "../molecules/LiveLink";
import { AgentLink } from "./AgentLink";

// Logo, the search of the list (kept in the URL as ?q=), Settings and the background agent at work and the live run.
export function Header() {
  const navigate = useNavigate();
  const onList = useRouterState({ select: (s) => s.location.pathname === "/" });
  const [theme, setTheme] = useState(getTheme);
  const q = useSearch({ strict: false, select: (s: { q?: string }) => s.q ?? "" });
  return (
    <header className="sticky top-0 z-30 flex items-center gap-4 border-b border-line bg-bg/95 px-6 py-3 backdrop-blur">
      <Link to="/" search={{}} aria-label="runit, all runs" className="inline-flex items-center gap-2 font-medium text-ink hover:no-underline"><Logo />runit</Link>
      <label className="relative max-w-md flex-1">
        <span className="sr-only">Search tickets, journeys and parameters</span>
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-mute" />
        <Input id="q" type="search" prefix={undefined} className="rounded-full pl-9" placeholder="Search tickets, journeys, parameters" autoComplete="off" value={q}
          onChange={(e) => void navigate({ to: "/", search: (p: Record<string, unknown>) => ({ ...p, q: e.target.value || undefined }), replace: onList })} />
      </label>
      <div className="ml-auto flex items-center gap-3">
        <AgentLink />
        <LiveLink />
        <Button variant="text" icon onClick={() => setTheme(nextTheme(theme))} aria-label={`Theme: ${theme}. Change it`} title={`Theme: ${theme}`}><Icon name={theme === "light" ? "sun" : theme === "dark" ? "moon" : "auto"} /></Button>
        <LinkButton variant="text" icon href="/settings" onClick={(e) => { e.preventDefault(); void navigate({ to: "/settings" }); }} aria-label="Settings" title="Settings"><Icon name="settings" /></LinkButton>
      </div>
    </header>
  );
}
