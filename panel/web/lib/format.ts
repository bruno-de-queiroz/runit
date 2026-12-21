export const when = (iso: string | null | undefined, o: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }) => {
  const d = new Date(iso ?? ""); return Number.isNaN(+d) ? "" : d.toLocaleString([], o);
};
export const minsSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
