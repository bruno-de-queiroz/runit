import type { Status } from "../../lib/types";
import { LABEL, StatusGlyph } from "./StatusGlyph";

// A verdict as the glyph plus its word (and, optionally, how many).
export function Badge({ status, count }: { status: Status; count?: number }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><StatusGlyph status={status} />{count !== undefined && <b className="font-medium tabular-nums">{count}</b>}<span>{LABEL[status]}</span></span>;
}
