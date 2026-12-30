import { Button } from "../atoms/Button";
import { Select } from "../atoms/Select";
import { TABS, type Filters, type Tab } from "../../lib/runs";
import { cx } from "../../lib/cx";

const ALL = "__all";
type FilterOptions = { journey: string[]; cassette: string[]; env: string[]; params: { label: string; values: string[] }[] };

// Tabs by verdict, then the filters; every choice is written to the URL by the page. Clear keeps its place while hidden, so choosing a filter never moves the selects.
export function FilterBar({ tab, onTab, counts, filters, options, onFilter, onParam, onClear }: {
  tab: Tab; onTab: (t: Tab) => void; counts: Record<Tab, number>; filters: Filters; options: FilterOptions; onFilter: (k: "journey" | "env" | "cassette", v: string | undefined) => void; onParam: (label: string, v: string | undefined) => void; onClear?: () => void;
}) {
  const choose = (label: string, value: string | undefined, values: string[], on: (v: string | undefined) => void) => (values.length < 2 && !value ? null : (
    <div key={label} className="w-48"><Select label={label} value={value ?? ALL} onChange={(v) => on(v === ALL ? undefined : v)} options={[{ value: ALL, label: `${label}: all` }, ...values.map((v) => ({ value: v, label: `${label}: ${v}` }))]} /></div>
  ));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Show tickets" className="flex flex-wrap gap-2">
        {TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => onTab(id)} className={cx("inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-transparent px-3", tab === id ? "bg-ink text-surface" : "bg-chip text-ink hover:border-line hover:bg-hover")}>{label}<span className="tabular-nums opacity-70">{counts[id]}</span></button>)}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">{choose("Journey", filters.journey, options.journey, (v) => onFilter("journey", v))}{choose("Cassette", filters.cassette, options.cassette, (v) => onFilter("cassette", v))}{options.params.map((o) => choose(o.label, filters.p?.[o.label], o.values, (v) => onParam(o.label, v)))}{choose("Environment", filters.env, options.env, (v) => onFilter("env", v))}<Button variant="text" className={cx(!onClear && "invisible")} disabled={!onClear} onClick={onClear}>Clear</Button></div>
    </div>
  );
}
