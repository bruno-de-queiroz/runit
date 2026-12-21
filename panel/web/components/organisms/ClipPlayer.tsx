import { useRef, useState, type ReactNode } from "react";
import { cx } from "../../lib/cx";
import { useStoredFlag, useStoredSize } from "../../lib/stored";
import { remoteHref, type Run, type Usage } from "../../lib/runs";
import { Logo } from "../atoms/Logo";
import { Text } from "../atoms/Text";
import { Checkbox } from "../atoms/Checkbox";
import { Grip } from "../molecules/Grip";
import { FoldButton } from "../atoms/FoldButton";
import { CheckList } from "../molecules/CheckList";
import { Timeline } from "../molecules/Timeline";

const VIDEO = { min: 160 } as const;
const videoMax = () => Math.round(window.innerHeight * 0.8), videoDef = () => Math.round(window.innerHeight * 0.4);

const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
const usageLine = (u: Usage) => `${u.model ?? "Model unknown"} · ${k(u.input + u.cacheWrite + u.cacheRead + u.output)} tokens (${k(u.input + u.cacheWrite + u.cacheRead)} in, ${k(u.output)} out) · ${u.calls} calls`;
// The recording of the run with its timeline and checks. One clip per run.
export function ClipPlayer({ run, below }: { run: Run; below?: ReactNode }) {
  const [onlyFailures, setOnlyFailures] = useStoredFlag("runit.onlyFailures", false);
  const [duration, setDuration] = useState(0), [time, setTime] = useState(0), [busy, setBusy] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const height = useStoredSize("runit.vmax", VIDEO.min, videoMax, videoDef);
  const [dockOpen, setDockOpen] = useStoredFlag("runit.dockOpen", false);
  const clip = run.clips[0], markers = run.markers;
  const now = markers.reduce((n, m, i) => (m.seconds <= time + 0.25 ? i : n), -1);
  const seek = (s: number) => { if (video.current) { video.current.currentTime = s; window.scrollTo(0, 0); } };

  if (!run.clips.length) {
    const held = run.remoteClips ?? [];
    return <Text tone="muted" className="rounded-lg border border-line p-4">{held.length ? <>This run's recording is held remotely and is not on this machine: {held.map((c, i) => <span key={i}>{i > 0 && "; "}{remoteHref(run, `r:${c.name ?? ""}`) ? <a href={remoteHref(run, `r:${c.name ?? ""}`)} target="_blank" rel="noopener">open ↗</a> : "no link recorded"}</span>)}. Restore it to play it here with the checks.</> : "No clip was recorded for this run. The criteria on the right still apply."}</Text>;
  }
  return (
    <div className="grid gap-3">
      <div className="relative overflow-hidden rounded-xl bg-stage">
        <video ref={video} key={clip?.id} src={clip ? clip.url ?? `/media/${clip.id}` : undefined} controls preload="metadata" aria-label={`Recording for ${run.env.journeyName ?? run.slug}`} style={{ maxHeight: height.size }} className="mx-auto block w-full"
          onLoadStart={() => setBusy(true)} onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration); setBusy(false); }} onCanPlay={() => setBusy(false)} onError={() => setBusy(false)}
          onWaiting={(e) => setBusy(e.currentTarget.readyState < 3)} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} />
        <div role="status" aria-label="Loading the recording" className={cx("pointer-events-none absolute inset-0 grid place-items-center bg-stage/60", !busy && "hidden")}><Logo size={72} /></div>
      </div>
      <Timeline markers={markers} duration={duration} time={time} now={now} onSeek={seek} />
      {below}
      {run.effort && <Text tone="small" className="tabular-nums">{usageLine(run.effort)}</Text>}
      <Grip axis="y" grow="down" label="Resize the video" value={height.size} min={VIDEO.min} max={videoMax()} onChange={height.resize} onReset={height.reset} className="-my-1 h-2" />
      <section aria-label="Checks in the clip" className="sticky bottom-0 z-20 -mx-6 border-t border-line bg-bg px-6">
        <div className="flex min-h-11 items-center gap-4">
          <button type="button" tabIndex={-1} aria-hidden onClick={() => setDockOpen(!dockOpen)} className="cursor-pointer text-left font-medium">
            Checks in the clip<Text as="span" tone="small" className="ml-2 font-normal tabular-nums">{markers.length}</Text>
          </button>
          {dockOpen && <label className="flex items-center gap-2"><Checkbox label="Failures and errors only" checked={onlyFailures} onChange={setOnlyFailures} />Failures and errors only</label>}
          <FoldButton expanded={dockOpen} label={dockOpen ? "Collapse the checks" : "Show the checks"} turn={dockOpen ? "" : "rotate-180"} onClick={() => setDockOpen(!dockOpen)} className="ml-auto" />
        </div>
        {dockOpen && <div className="grid gap-2 pb-3">
          <CheckList markers={markers} now={now} onlyFailures={onlyFailures} onSeek={seek}
            empty={markers.length ? "No failures or errors in this clip." : "This run has no clip timestamps, so there are no markers. Older runs were recorded before they were kept."} />
        </div>}
      </section>
    </div>
  );
}
