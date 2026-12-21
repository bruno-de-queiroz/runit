import { useCallback, useEffect, useState } from "react";

// Layout choices the user makes (a panel width, a folded panel) are remembered in this browser. Storage may be blocked; the layout still works then.
export const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
export const write = (key: string, value: string | null) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* blocked */ } };

// A size in pixels kept inside [min, max()] and remembered; the default is not stored, so resetting forgets the choice.
export function useStoredSize(key: string, min: number, max: () => number, def: () => number) {
  const clamp = useCallback((n: number) => Math.max(min, Math.min(max(), Math.round(n))), [min, max]);
  const [size, setSize] = useState(() => clamp(Number(read(key)) || def()));
  useEffect(() => { const fit = () => setSize((s) => clamp(s)); window.addEventListener("resize", fit); return () => window.removeEventListener("resize", fit); }, [clamp]);
  const resize = useCallback((n: number) => { const s = clamp(n); setSize(s); write(key, s === def() ? null : String(s)); }, [clamp, key, def]);
  const reset = useCallback(() => resize(def()), [resize, def]);
  return { size, resize, reset };
}

// A yes/no choice, remembered. `on` is stored as "1".
export function useStoredFlag(key: string, initial: boolean) {
  const [flag, setFlag] = useState(() => { const v = read(key); return v === null ? initial : v === "1"; });
  const set = useCallback((f: boolean) => { setFlag(f); write(key, f === initial ? null : f ? "1" : "0"); }, [key, initial]);
  return [flag, set] as const;
}
