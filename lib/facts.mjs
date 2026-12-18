// A recorded cassette keeps what the agent learned in facts.json: fixed fields, each a short list of one-line items, no free prose
// document. cassette.md is generated from it (and from the header), so it cannot drift: `cassette validate` fails when the two differ.
// A hand-written cassette has no facts.json and keeps its own cassette.md.
export const FACT_SECTIONS = [["identity", "Identity"], ["locale", "Locale"], ["navigation", "Navigation"], ["quirks", "Quirks"], ["testData", "Test data"], ["neverDo", "Never do"], ["e2e", "End-to-end tests"]];
// Sections that may be missing or empty: an older facts.json and its cassette.md stay valid, and the section is written only when it has items.
export const OPTIONAL_SECTIONS = new Set(["e2e"]);
const MAX_ITEMS = 30, MAX_LEN = 240;
// The marker line of a generated cassette.md: `record render` refuses to overwrite a cassette.md that does not carry it.
export const GENERATED = "Generated from facts.json by `record render`: change facts.json, not this file.";
// Cassettes made while the command was still called `train` carry this line. They stay valid, and render replaces it.
export const LEGACY_GENERATED = GENERATED.replace("record render", "train render");
export const withCurrentMarker = (md) => md.split("\n").map((l) => (l === LEGACY_GENERATED ? GENERATED : l)).join("\n");

// One line of plain text. No control, format (zero-width, bidi, tag), private-use, unassigned or line-separator characters: they hide
// text from the person reviewing cassette.md or split a line. No `<` (an HTML comment hides text), and nothing that would turn into
// structure when rendered (heading, fence, rule, setext underline).
export const oneLine = (v, max = MAX_LEN) => typeof v === "string" && v.trim() === v && v.length > 0 && v.length <= max && !/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}<]/u.test(v) && !/^(#|```|---|===|>|\s)/.test(v);
const item = (v) => oneLine(v);

export const emptyFacts = () => Object.fromEntries(FACT_SECTIONS.filter(([k]) => !OPTIONAL_SECTIONS.has(k)).map(([k]) => [k, []]));

// The problems of a parsed facts.json, as plain sentences; an empty list means valid.
export function factsErrors(f) {
  if (!f || typeof f !== "object" || Array.isArray(f)) return ["facts.json must hold one JSON object"];
  const e = [], keys = FACT_SECTIONS.map(([k]) => k);
  for (const k of Object.keys(f)) if (!keys.includes(k)) e.push(`facts.json: unknown field "${k}" (allowed: ${keys.join(", ")})`);
  for (const k of keys) {
    const list = f[k];
    if (list === undefined && OPTIONAL_SECTIONS.has(k)) continue;
    if (!Array.isArray(list)) { e.push(`facts.json: "${k}" must be a list`); continue; }
    if (list.length > MAX_ITEMS) e.push(`facts.json: "${k}" has more than ${MAX_ITEMS} items`);
    list.forEach((v, i) => { if (!item(v)) e.push(`facts.json: ${k}[${i}] must be one line of plain text of at most ${MAX_LEN} characters, not starting with "#", "---", a code fence or a space`); });
  }
  return e;
}

// cassette.md for a valid header and valid facts. Deterministic: the same input gives the same bytes.
export function renderCassetteMd(header, facts) {
  const body = FACT_SECTIONS.filter(([k]) => !OPTIONAL_SECTIONS.has(k) || facts[k]?.length).map(([k, title]) => `## ${title}\n${facts[k].length ? facts[k].map((v) => `- ${v}`).join("\n") : "- nothing recorded yet"}\n`);
  return [`# ${header.client}`, "", `Written by an agent from what it saw in the product: knowledge, not rules. Summary: ${header.summary}`, "", GENERATED, "", ...body].join("\n");
}
