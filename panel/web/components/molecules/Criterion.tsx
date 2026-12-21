import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { when } from "../../lib/format";
import type { Run } from "../../lib/runs";
import { LABEL, StatusGlyph } from "../atoms/StatusGlyph";
import { Text } from "../atoms/Text";
import { Screenshots } from "./Screenshots";

// One acceptance criterion: its verdict and text, and (open for anything but a pass) the reason and the screenshots.
export function Criterion({ run, ac }: { run: Run; ac: Run["acs"][number] }) {
  return (
    <Collapsible defaultOpen={ac.status !== "PASS" && ac.status !== "NOT_RUN"} className={ac.na ? "opacity-60" : undefined}>
      <CollapsibleTrigger className="grid w-full cursor-pointer grid-cols-[16px_auto_minmax(0,1fr)] items-start gap-2 rounded-lg p-2 text-left hover:bg-hover">
        <span className="grid h-lh place-items-center"><StatusGlyph status={ac.status} hollow={ac.status === "NOT_RUN"} /></span><span className="font-mono text-mute">{ac.id}</span><span>{ac.sourceQuote || ac.text}</span>
      </CollapsibleTrigger>
      <CollapsiblePanel className="grid gap-2 pb-2 pl-9">
        {ac.carried && <Text tone="muted">Result from the earlier run of {when(ac.fromAt)}; this run did not cover it.</Text>}
        <Text><b className="font-medium">{LABEL[ac.status]}.</b> {ac.reason}</Text>
        <Screenshots run={run} names={ac.shots} />
      </CollapsiblePanel>
    </Collapsible>
  );
}
