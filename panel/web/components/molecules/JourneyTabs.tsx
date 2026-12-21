import { journeyName, paramsLine, sum, worst, type Run } from "../../lib/runs";
import { StatusGlyph } from "../atoms/StatusGlyph";
import { Select } from "../atoms/Select";
import { Tabs } from "../atoms/Tabs";
import { Text } from "../atoms/Text";
import { Field } from "./Field";

// The runs of one session are organised by journey when they all name one and there is more than one: a tab per journey, and inside it a take,
// the run of that journey with one set of parameters (TakeSelect, in the side panel). Otherwise there is one row of tabs, a tab per take.
export const byJourney = (runs: Run[]) => new Set(runs.map((x) => x.env.journey)).size > 1 && runs.every((x) => !!x.env.journey);

const take = (x: Run, withParams: boolean) => <><StatusGlyph status={worst(x.counts)} /><span>{journeyName(x)}</span>{withParams && <Text as="span" tone="small">{paramsLine(x)}</Text>}</>;

export function JourneyTabs({ runs, run, onPick }: { runs: Run[]; run: Run; onPick: (id: string) => void }) {
  if (!byJourney(runs)) {
    const many = new Set(runs.map(paramsLine)).size > 1;
    return <Tabs label="Takes in this run" value={run.id} onChange={onPick} items={runs.map((x) => ({ value: x.id, content: take(x, many) }))} />;
  }
  const letters = [...new Set(runs.map((x) => x.env.journey ?? ""))].sort();
  const first = (j: string) => { const of = runs.filter((x) => x.env.journey === j); return (of.find((x) => paramsLine(x) === paramsLine(run)) ?? of[0])?.id ?? run.id; };
  return (
    <Tabs fill label="Journeys in this run" value={run.env.journey ?? ""} onChange={(j) => onPick(first(j))}
      items={letters.map((j) => { const of = runs.filter((x) => x.env.journey === j); const name = of.find((x) => x.env.journeyName)?.env.journeyName; return { value: j, title: name ? `Journey ${j}: ${name}` : `Journey ${j}`, content: <><StatusGlyph status={worst(sum(of))} />{name ? <><span className="min-w-0 truncate">{name}</span><Text as="span" tone="small" className="font-mono">{j}</Text></> : <span className="whitespace-nowrap">Journey {j}</span>}</> }; })} />
  );
}

// The takes of the chosen journey as a select titled Take, pinned at the top of the side panel (it does not scroll with the criteria). Always shown when runs are organised by journey, even with one take, so the rail does not move between journeys.
export function TakeSelect({ runs, run, onPick }: { runs: Run[]; run: Run; onPick: (id: string) => void }) {
  if (!byJourney(runs)) return null;
  const takes = runs.filter((x) => x.env.journey === run.env.journey);
  return (
    <Field label="Take">
      <Select label={`Take in journey ${run.env.journey}`} value={run.id} onChange={onPick} options={takes.map((x) => ({ value: x.id, label: paramsLine(x) || journeyName(x), icon: <StatusGlyph status={worst(x.counts)} /> }))} />
    </Field>
  );
}
