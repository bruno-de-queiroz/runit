import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { marksQuery } from "../../lib/queries";
import { Icon } from "./Icon";

// The logo of a provider by the name the agent recorded (its name in panel/marks.json), or a neutral icon for a ticket or a folder.
// A logo's gradients are referenced by id, and a copy hidden from view (display: none) hides its ids from the visible copies, so each copy gets its own.
export function BrandMark({ provider, kind }: { provider?: string; kind: "ticket" | "folder" }) {
  const uid = useId().replace(/\W/g, "");
  const { data } = useQuery(marksQuery);
  const icon = data?.icons[data.aliases[(provider ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")] ?? ""];
  if (!icon) return <Icon name={kind} className="size-4 flex-none text-mute" />;
  return <svg viewBox={`0 0 ${icon.width} ${icon.height}`} aria-hidden="true" className="size-4 flex-none" dangerouslySetInnerHTML={{ __html: icon.body.replace(/(\bid="|url\(#|href="#)([\w-]+)/g, `$1$2-${uid}`) }} />;
}
