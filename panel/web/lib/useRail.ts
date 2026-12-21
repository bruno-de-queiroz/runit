import { useStoredFlag, useStoredSize } from "./stored";

// The detail page's side panel: its width and whether it is folded away.
export const RAIL = { min: 280, def: 400, folded: 48 } as const;
const cap = () => Math.min(760, Math.round(window.innerWidth * 0.6));
const def = () => RAIL.def;

export function useRail() {
  const { size, resize, reset } = useStoredSize("runit.rail", RAIL.min, cap, def);
  const [folded, fold] = useStoredFlag("runit.railMin", false);
  return { width: size, folded, resize, reset, fold, max: cap };
}
