// What an agent run must answer, whatever agent runs it: one JSON object. The dashboard renders each status, so the shape is
// checked here, by hand, before anything from the model reaches the page. The text is untrusted (it can echo remote content).
import { clean as text, httpsUrl } from "../url.mjs";

export const STATUSES = ["done", "needs_login", "needs_input", "failed"];
// Where in a play run a question belongs (the phases the skill reports, minus publishing, which a dry run skips).
export const STEP_IDS = ["setup", "extract", "testing"];
// The id an agent gives its session (a UUID), which a follow-up turn resumes.
export const SESSION_ID = /^[0-9a-f-]{36}$/i;

// JSON Schema for the adapters that can enforce one; the same shape is described in the prompt for those that cannot.
export const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "message"],
  properties: {
    status: { enum: STATUSES },
    message: { type: "string", maxLength: 1000 },
    service: { type: "string", maxLength: 80 },
    step: { enum: STEP_IDS },
    login: { type: "object", additionalProperties: false, required: ["service", "how"], properties: { service: { type: "string", maxLength: 80 }, how: { type: "string", maxLength: 300 } } },
    questions: { type: "array", maxItems: 5, items: { type: "object", additionalProperties: false, required: ["id", "text"], properties: { id: { type: "string", pattern: "^[a-z0-9_-]{1,30}$" }, text: { type: "string", maxLength: 300 }, options: { type: "array", maxItems: 8, items: { type: "string", maxLength: 80 } } } } },
    files: { type: "array", maxItems: 200, items: { type: "string", maxLength: 200 } },
    link: { type: "string", maxLength: 500 },
  },
};

// The agent's answer -> a clean object, or an Error saying why it cannot be used.
export function validateOutput(o) {
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error("the answer is not a JSON object");
  if (!STATUSES.includes(o.status)) throw new Error(`status must be one of ${STATUSES.join(", ")}`);
  const out = { status: o.status, message: text(o.message, 1000) };
  if (!out.message) throw new Error("the answer has no message");
  if (o.service !== undefined) out.service = text(o.service, 80);
  if (o.step !== undefined) { if (!STEP_IDS.includes(o.step)) throw new Error(`step must be one of ${STEP_IDS.join(", ")}`); out.step = o.step; }
  if (o.login !== undefined) {
    if (!o.login || typeof o.login !== "object") throw new Error("login must be an object");
    out.login = { service: text(o.login.service, 80), how: text(o.login.how, 300) };
  }
  if (o.questions !== undefined) {
    if (!Array.isArray(o.questions) || o.questions.length > 5) throw new Error("questions must be a list of at most 5");
    out.questions = o.questions.map((q) => {
      if (!q || !/^[a-z0-9_-]{1,30}$/.test(q.id ?? "") || !text(q.text, 300)) throw new Error("each question needs an id (a-z, 0-9, _ -) and a text");
      const options = Array.isArray(q.options) ? q.options.slice(0, 8).map((x) => text(x, 80)).filter(Boolean) : undefined;
      return { id: q.id, text: text(q.text, 300), ...(options?.length ? { options } : {}) };
    });
  }
  if (o.files !== undefined) out.files = (Array.isArray(o.files) ? o.files : []).slice(0, 200).map((f) => text(f, 200)).filter(Boolean);
  // A question is one way to need input; a list of the runs a folder holds is the other (runit shows the runner that list and asks).
  if (o.status === "needs_input" && !out.questions?.length && !out.files?.length) throw new Error("needs_input must carry at least one question or the files to choose from");
  if (o.link !== undefined && o.link !== "") { if (!httpsUrl(o.link)) throw new Error("link must be an https address"); out.link = o.link; }
  return out;
}
