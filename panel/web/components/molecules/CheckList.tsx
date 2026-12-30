import { useEffect, useRef } from "react";
import { cx } from "../../lib/cx";
import { shownKind, type Run } from "../../lib/runs";
import { StatusGlyph } from "../atoms/StatusGlyph";
import { Text } from "../atoms/Text";

// The checks of the clip in time order; the one playing now is marked. Click one to jump the video to it.
export function CheckList({ markers, now, onlyFailures, empty, onSeek }: { markers: Run["markers"]; now: number; onlyFailures: boolean; empty: string; onSeek: (seconds: number) => void }) {
  const cur = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { cur.current?.scrollIntoView({ block: "nearest" }); }, [now]);
  const rows = markers.map((m, i) => ({ m, i, k: shownKind(m) })).filter(({ k }) => !onlyFailures || k === "fail" || k === "error");
  if (!rows.length) return <Text tone="muted">{empty}</Text>;
  return (
    <ul className="m-0 grid max-h-[22vh] list-none gap-0.5 overflow-x-hidden overflow-y-auto p-0 [scrollbar-gutter:stable]">
      {rows.map(({ m, i, k }) => (
        <li key={i}><button ref={i === now ? cur : undefined} type="button" aria-current={i === now} onClick={() => onSeek(m.seconds)} className={cx("grid w-full cursor-pointer grid-cols-[3.5rem_16px_minmax(0,1fr)] items-start gap-2 rounded-lg p-2 text-left hover:bg-hover", i === now && "bg-hover")}>
          <span className="font-mono text-mute tabular-nums">{m.at}</span><span className="mt-0.5"><StatusGlyph status={k} /></span>
          <span className="min-w-0"><span>{m.ac && <b className="mr-1.5 font-mono font-medium text-mute">{m.ac}</b>}{m.label}</span>{k !== "question" && (m.expected || m.observed) && <Text tone="small">{m.expected && `Expected: ${m.expected}`}{m.expected && m.observed && " · "}{m.observed && `Observed: ${m.observed}`}</Text>}</span>
        </button></li>
      ))}
    </ul>
  );
}
