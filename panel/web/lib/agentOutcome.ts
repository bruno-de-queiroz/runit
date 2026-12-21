import type { NoticeTone } from "../components/molecules/Notice";
import type { AgentAnswer } from "./types";

// How an agent answer that is not "done" reads to the runner: the same words in the dialog that asked and in the header pill.
// `after` is appended to a needs_input detail (the header has no form to answer with).
export function problem(a: AgentAnswer, after = ""): { tone: NoticeTone; title: string; detail: string } {
  if (a.status === "needs_login") return { tone: "wait", title: "Needs a login", detail: `${a.message}. ${a.login?.how ?? ""}`.trim() };
  if (a.status === "needs_input") return { tone: "wait", title: "Needs your input", detail: a.message + after };
  return { tone: "bad", title: "It did not work", detail: a.message };
}
