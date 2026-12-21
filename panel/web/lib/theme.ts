// The colour theme: the system's, or light or dark by choice. The choice is kept in the browser and set on <html> as data-theme.
export type Theme = "system" | "light" | "dark";
const KEY = "runit.theme", ORDER: Theme[] = ["system", "light", "dark"];
export const getTheme = (): Theme => { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; };
export function applyTheme(t: Theme) { if (t === "system") document.documentElement.removeAttribute("data-theme"); else document.documentElement.dataset.theme = t; }
export function nextTheme(t: Theme): Theme { const n = ORDER[(ORDER.indexOf(t) + 1) % ORDER.length] ?? "system"; localStorage.setItem(KEY, n); applyTheme(n); return n; }
