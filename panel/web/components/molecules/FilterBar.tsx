import type { ReactNode } from "react";
import { Button } from "../atoms/Button";
import { Select } from "../atoms/Select";
import { TABS, type Filters, type Tab } from "../../lib/runs";
import { cx } from "../../lib/cx";

const ALL = "__all";
export type FilterOptions = { journey: string[]; cassette: string[]; env: string[]; params: { label: string; values: string[] }[] };

// Tabs by verdict, then the filters; every choice is written to the URL by the page.
export function FilterBar({ tab, onTab, counts, filters, options, onFilter, onParam, onClear, selection }: {
  tab: Tab; onTab: (t: Tab) => void; counts: Record<Tab, number>; filters: Filters; options: FilterOptions; onFilter: (k: "journey" | "env" | "cassette", v: string | undefined) => void; onParam: (label: string, v: string | undefined) => void; onClear?: () => void; selection?: ReactNode;
}) {
  const choose = (label: string, value: string | undefined, values: string[], on: (v: string | undefined) => void) => (values.length < 2 && !value ? null : (
    <div key={label} className="w-48"><Select label={label} value={value ?? ALL} onChange={(v) => on(v === ALL ? undefined : v)} options={[{ value: ALL, label: `${label}: all` }, ...values.map((v) => ({ value: v, label: `${label}: ${v}` }))]} /></div>
  ));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Show tickets" className="flex flex-wrap gap-2">
        {TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => onTab(id)} className={cx("inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-transparent px-3", tab === id ? "bg-ink text-surface" : "bg-chip text-ink hover:border-line hover:bg-hover")}>{label}<span className="tabular-nums opacity-70">{counts[id]}</span></button>)}
      </div>
      {selection && <div className="flex items-center gap-3 border-l border-line pl-3">{selection}</div>}
      <div className="ml-auto flex flex-wrap items-center gap-2">{choose("Journey", filters.journey, options.journey, (v) => onFilter("journey", v))}{choose("Cassette", filters.cassette, options.cassette, (v) => onFilter("cassette", v))}{options.params.map((o) => choose(o.label, filters.p?.[o.label], o.values, (v) => onParam(o.label, v)))}{choose("Environment", filters.env, options.env, (v) => onFilter("env", v))}{onClear && <Button variant="text" onClick={onClear}>Clear</Button>}</div>
    </div>
  );
}
