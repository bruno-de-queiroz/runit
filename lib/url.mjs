// The one place that decides what counts as a link and a reference. Everything here may come from an agent that read it from a
// remote source, so it is untrusted: links are https only, and the text that ends up in the dashboard, in commands and in prompts
// to the agent is limited to plain characters. Names and ids are opaque, never parsed.
const PLAIN = /^[^\u0000-\u001f\u007f]{1,500}$/;
export const PROVIDER = /^[\w .+-]{1,40}$/;
const ID = /^[^\s'"`<>\\$\u0000-\u001f\u007f]{1,200}$/;
const URL_BAD = /[\s'"`<>\\$\u0000-\u001f\u007f]/;

export const text = (v) => (typeof v === "string" && PLAIN.test(v.trim()) ? v.trim() : null);

// An https link without spaces, quotes, backticks, `$`, angle brackets, backslashes or credentials.
export function httpsUrl(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > 500 || URL_BAD.test(s)) return null;
  try { const u = new URL(s); return u.protocol === "https:" && u.hostname && !u.username && !u.password ? s : null; } catch { return null; }
}

// A reference to something held elsewhere: { provider?, url?, id? }, or null when it has neither a usable url nor an id.
export function ref(v) {
  const out = {}, provider = typeof v?.provider === "string" ? v.provider.trim() : "", id = typeof v?.id === "string" ? v.id.trim() : "", url = httpsUrl(v?.url);
  if (PROVIDER.test(provider)) out.provider = provider;
  if (ID.test(id)) out.id = id;
  if (url) out.url = url;
  return out.id || out.url ? out : null;
}
