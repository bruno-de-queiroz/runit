// Every call to panel/server.ts goes through here. Writes carry the per-start token the server hands to this page.
export class ApiError extends Error {
  field?: string;
  constructor(message: string, field?: string) { super(message); this.field = field; }
}

let token: Promise<string> | null = null;
const tokenOf = () => (token ??= fetch("/api/active").then((r) => r.json()).then((d: { agentToken: string }) => d.agentToken));

export async function api<T>(path: string, init: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? "GET", write = method !== "GET";
  const headers: Record<string, string> = {};
  if (write) headers["x-runit-token"] = await tokenOf();
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(path, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  const data = (await r.json().catch(() => ({}))) as { error?: string; field?: string };
  if (!r.ok || data.error) throw new ApiError(data.error ?? `HTTP ${r.status}`, data.field);
  return data as T;
}
