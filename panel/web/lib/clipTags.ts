import type { Run, Ticket } from "./runs";

// A clip stamped by tag-media carries its run inside it, as Matroska tags. These are read in the browser from the dropped file: nothing is uploaded and the server is not asked.
const EBML = { header: 0x1a45dfa3, segment: 0x18538067, tags: 0x1254c367, tag: 0x7373, simple: 0x67c8, name: 0x45a3, value: 0x4487 };
type Vint = { len: number; v: number; unknown: boolean };
type El = { id: number; start: number; end: number };

function vint(b: Uint8Array, i: number, keepMarker: boolean): Vint | null {
  let len = 1, mask = 0x80;
  while (len <= 8 && !((b[i] ?? 0) & mask)) { len++; mask >>= 1; }
  if (len > 8 || i + len > b.length) return null;
  let v = keepMarker ? b[i] ?? 0 : (b[i] ?? 0) & (mask - 1), unknown = ((b[i] ?? 0) & (mask - 1)) === mask - 1;
  for (let j = 1; j < len; j++) { v = v * 256 + (b[i + j] ?? 0); if (b[i + j] !== 255) unknown = false; }
  return { len, v, unknown };
}
function* elements(b: Uint8Array, from = 0, to = b.length): Generator<El> {
  for (let i = from; i < to;) {
    const id = vint(b, i, true), size = id && vint(b, i + id.len, false);
    if (!id || !size) return;
    const start = i + id.len + size.len;
    yield { id: id.v, start, end: size.unknown ? to : Math.min(to, start + size.v) };
    i = size.unknown ? to : start + size.v;
  }
}
function simpleTags(b: Uint8Array, from: number, to: number, out: Record<string, string>) {
  for (const e of elements(b, from, to)) {
    if (e.id === EBML.tag) simpleTags(b, e.start, e.end, out);
    else if (e.id === EBML.simple) {
      let name = "", value = "";
      for (const c of elements(b, e.start, e.end)) {
        const text = new TextDecoder().decode(b.subarray(c.start, c.end));
        if (c.id === EBML.name) name = text; else if (c.id === EBML.value) value = text;
      }
      if (name) out[name] = value;
    }
  }
}

// Walks the top-level elements by their headers only, so a clip of many megabytes is never read whole.
export async function readTags(file: File): Promise<Record<string, string>> {
  const read = async (from: number, n: number) => new Uint8Array(await file.slice(from, Math.min(file.size, from + n)).arrayBuffer());
  const out: Record<string, string> = {};
  const first = [...elements(await read(0, 64))][0];
  if (!first || first.id !== EBML.header) throw new Error("This is not a WebM/Matroska file.");
  let pos = first.end;
  while (pos < file.size) {
    const h = await read(pos, 16), id = vint(h, 0, true), size = id && vint(h, id.len, false);
    if (!id || !size) break;
    const start = pos + id.len + size.len;
    if (id.v === EBML.segment) { pos = start; continue; }
    if (size.unknown) break;
    if (id.v === EBML.tags) { const body = await read(start, size.v); simpleTags(body, 0, body.length, out); }
    pos = start + size.v;
  }
  return out;
}

const json = <T,>(x: string | undefined, d: T): T => { try { return x ? JSON.parse(x) as T : d; } catch { return d; } };

// A clip stamped before the parameters existed carried team, project and locale as tags of their own.
const legacyParams = (t: Record<string, string>) => [["Team", t.RUNIT_TEAM], ["Project", t.RUNIT_PROJECT], ["Locale", t.RUNIT_LOCALE]].filter(([, v]) => v).map(([label, value]) => ({ label: label ?? "", value: value ?? "" }));

// The dropped clip as a one-run ticket. Only a clip stamped by runit is accepted. The clip is played from the file in the browser (an object URL).
export function ticketFromTags(t: Record<string, string>, file: File): Ticket {
  if (t.RUNIT_GENERATOR !== "runit") throw new Error("This clip has no runit tags. Only clips recorded by runit (and stamped by tag-media) can be opened.");
  const markers = json<Run["markers"]>(t.RUNIT_MARKERS, []), counts = json<Run["counts"]>(t.RUNIT_COUNTS, {});
  const acs = json<Run["acs"] | null>(t.RUNIT_ACS, null)?.map((a) => ({ ...a, shots: [] }))
    ?? [...new Map(markers.filter((m) => m.ac).map((m) => [m.ac, m])).values()].map((m) => ({ id: m.ac ?? "", text: "", status: m.acStatus ?? "NOT_RUN", reason: "", sourceQuote: "", steps: 0, shots: [] }));
  const questions = json<Run["questions"] | null>(t.RUNIT_QUESTIONS, null)?.map((q) => ({ severity: q.severity, text: q.text, ac: q.ac, screenshot: null }))
    ?? markers.filter((m) => m.kind === "question").map((m) => ({ severity: undefined, text: m.label ?? "", ac: m.ac ?? null, screenshot: null }));
  const key = t.RUNIT_TICKET || "Clip";
  const run: Run = {
    id: "local", key, slug: "", runId: t.RUNIT_RUN_ID ?? "", group: "local", current: true,
    ticket: { key: t.RUNIT_TICKET, title: t.RUNIT_TICKET_TITLE, url: t.RUNIT_TICKET_URL },
    env: { journeyName: t.RUNIT_JOURNEY ?? t.RUNIT_TEAM, params: json<{ label: string; value: string }[]>(t.RUNIT_PARAMS, legacyParams(t)), host: t.RUNIT_ENV ?? "" },
    mode: t.RUNIT_MODE, runner: t.RUNIT_RUNNER, startedAt: t.RUNIT_STARTED, effort: json<Run["effort"]>(t.RUNIT_EFFORT, null), counts, markers, shots: {}, acs, questions,
    clips: [{ id: "local", url: URL.createObjectURL(file), name: file.name }],
  };
  return { key, localPath: "", runs: [run] };
}
