// Host patterns, the one grammar for the allowed-host list in the settings and for a cassette's match.hosts / neverHosts.
// A pattern is dot-separated labels; `*` inside a label stands for any run of letters, digits and "-" within that one label
// (so "*.example.com" is exactly one label deeper, never "a.b.example.com"). A pattern with a wildcard must keep its last two
// labels literal, so "*.com" and "*.*.io" can never open the allowlist to the world. A pattern without a wildcard is an exact host.
const LABEL = /^[a-z0-9*]([a-z0-9*-]{0,61}[a-z0-9*])?$/;

export function validHostGlob(g) {
  if (typeof g !== "string" || g.length > 253 || g !== g.toLowerCase()) return false;
  const labels = g.split(".");
  if (!labels.every((l) => LABEL.test(l))) return false;
  if (!g.includes("*")) return true;
  return labels.length >= 3 && !labels.slice(-2).some((l) => l.includes("*"));
}

const toRegex = (label) => new RegExp(`^${label.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\-]/g, "\\$&")).join("[a-z0-9-]*")}$`);

// How specific a pattern is for a host, or 0 when it does not match: more literal labels first, then more literal characters (including those inside a wildcard label).
export function hostScore(glob, host) {
  if (!validHostGlob(glob) || typeof host !== "string") return 0;
  const g = glob.split("."), h = host.toLowerCase().split(".");
  if (g.length !== h.length || !g.every((l, i) => toRegex(l).test(h[i]))) return 0;
  return g.filter((l) => !l.includes("*")).length * 1000 + g.join("").replaceAll("*", "").length + 1;
}

export const hostMatches = (glob, host) => hostScore(glob, host) > 0;

// The hostname of a URL, lower-cased; null when it is not one.
export function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase() || null; } catch { return null; }
}
