import { getRouteApi } from "@tanstack/react-router";
import { BulkDelete } from "../components/organisms/BulkDelete";
import { TicketList } from "../components/organisms/TicketList";

export function ListPage() {
  return <TicketList search={getRouteApi("/").useSearch()} bulk={(picked, clear) => <BulkDelete tickets={picked} onDone={clear} />} />;
}
