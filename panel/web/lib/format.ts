export const when = (iso: string | null | undefined, o: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }) => {
  const d = new Date(iso ?? ""); return Number.isNaN(+d) ? "" : d.toLocaleString([], o);
};
export const minsSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
// "45 s", "3 min", "1 h 05 min": a length of time for people.
export const span = (ms: number) => { const s = Math.round(ms / 1000); if (s < 60) return `${s} s`; const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; };
// 1234 -> "1.2k", 2_300_000 -> "2.3M".
export const compact = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Tokens in: every input token the model read (fresh input, cache writes and cache reads), as the run summary counts them; cache reads are a part of it, never added on top.
export const tokensIn = (t: { input: number; cacheWrite: number; cacheRead: number }) => t.input + t.cacheWrite + t.cacheRead;
