import { STEPS, type Active } from "./types";

// Where a phase (or a question's step) is in STEPS; -1 for none.
export const stepAt = (id: string | undefined) => STEPS.findIndex((s) => s.id === id);

// A run nobody has touched for ten minutes, while no task of this dashboard is running it, was abandoned (a restart dropped it).
export const isStale = (a: Active | null | undefined, running: boolean) => !!a && !running && Date.now() - Date.parse(a.updatedAt ?? a.startedAt) > 10 * 60_000;
