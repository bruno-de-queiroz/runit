import { when } from "../../lib/format";
import { held, localFiles, onlyRemote, type Run } from "../../lib/runs";
import { Icon } from "../atoms/Icon";
import { StatusGlyph } from "../atoms/StatusGlyph";

// Remote and local as two icons, each with its verdict mark; the words are the tooltip and the label for screen readers. Both are only what the skill recorded next to the run. runit asks no one, so "no record" is not proof that nothing was pushed or posted.
export function PublishState({ runs }: { runs: Run[] }) {
  const n = runs.length;
  if (!n) return null;
  const c = runs.filter(held).length, on = runs.filter((r) => localFiles(r).length).length, drv = runs.filter(onlyRemote).length;
  const remote = c === n ? { s: "PASS", l: "Remote: pushed", t: `Recorded ${when(runs[0]?.publish?.remote?.at)}.` } as const
    : c === 0 ? { s: "NOT_RUN", l: "Remote: no record", t: "No upload is recorded on this machine. The agent records it as soon as an upload finishes." } as const
    : { s: "UNVERIFIABLE", l: `Remote: ${c} of ${n} recorded`, t: "Only some journeys of this run have a recorded upload." } as const;
  const local = on === n ? { s: "PASS", l: "Local: on this machine", t: "The clip and screenshots of this run are in ~/.runit/tickets." } as const
    : on === 0 && drv ? { s: "NOT_RUN", l: "Local", t: "Nothing of this run is on this machine (deleted or imported). It is only held remotely: open the run to see it there or restore it." } as const
    : on === 0 ? { s: "NOT_RUN", l: "Local: no files", t: "This run has no clip or screenshot files." } as const
    : { s: "UNVERIFIABLE", l: `Local: ${on} of ${n}`, t: "Only some journeys of this run have their files on this machine." } as const;
  return <div className="flex items-center gap-2">{([[remote, "cloud"], [local, "computer"]] as const).map(([p, icon]) => (
    <span key={icon} role="img" aria-label={p.l} title={`${p.l}. ${p.t}`} className="relative inline-grid size-6 place-items-center text-mute"><Icon name={icon} className="size-5" /><span className="absolute -right-1 -bottom-1 origin-bottom-right scale-75 rounded-full bg-bg"><StatusGlyph status={p.s} /></span></span>
  ))}</div>;
}
