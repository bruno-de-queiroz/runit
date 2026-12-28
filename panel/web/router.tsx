import { createRootRoute, createRoute, createRouter, Outlet, useRouterState } from "@tanstack/react-router";
import { cx } from "./lib/cx";
import { Header } from "./components/organisms/Header";
import { WaveBackdrop } from "./components/atoms/WaveBackdrop";
import { listSearch } from "./components/organisms/TicketList";
import { ListPage } from "./pages/ListPage";
import { RunningPage } from "./pages/RunningPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TicketPage } from "./pages/TicketPage";
import { LocalPage } from "./pages/LocalPage";
import { PlayPage, playSearch } from "./pages/PlayPage";
import { StaleNotice } from "./components/molecules/StaleNotice";
import { DropZone } from "./components/organisms/DropZone";
import { NotFound, RouteError } from "./components/organisms/RouteFallbacks";

// Path routes: /  /running  /play  /settings  /local  /KEY  /KEY/play  /KEY/RUN-ID. The list's filters live in the query part. The server answers every such path with the same page.
// Every page uses the full width. The detail pages go edge to edge under the header (their side panel is full height); the others have a 24px margin.
function Layout() {
  const wide = useRouterState({ select: (s) => s.matches.some((m) => m.routeId === "/$key" || m.routeId === "/$key/$run" || m.routeId === "/local") });
  return <><a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to the content</a><WaveBackdrop /><Header /><StaleNotice /><DropZone /><main id="main" tabIndex={-1} className={cx(wide ? "[--head:61px]" : "px-6 py-6")}><Outlet /></main></>;
}
const root = createRootRoute({ component: Layout, notFoundComponent: NotFound, errorComponent: RouteError });
const list = createRoute({ getParentRoute: () => root, path: "/", validateSearch: listSearch, component: ListPage });
const running = createRoute({ getParentRoute: () => root, path: "/running", component: RunningPage });
const settings = createRoute({ getParentRoute: () => root, path: "/settings", component: SettingsPage });
const local = createRoute({ getParentRoute: () => root, path: "/local", component: LocalPage });
const play = createRoute({ getParentRoute: () => root, path: "/play", validateSearch: playSearch, component: PlayPage });
const ticketPlay = createRoute({ getParentRoute: () => root, path: "/$key/play", validateSearch: playSearch, component: PlayPage });
const ticket = createRoute({ getParentRoute: () => root, path: "/$key", component: TicketPage });
const ticketRun = createRoute({ getParentRoute: () => root, path: "/$key/$run", component: TicketPage });

export const router = createRouter({ routeTree: root.addChildren([list, running, settings, local, play, ticketPlay, ticket, ticketRun]), defaultNotFoundComponent: NotFound, defaultErrorComponent: RouteError });
declare module "@tanstack/react-router" { interface Register { router: typeof router } }
