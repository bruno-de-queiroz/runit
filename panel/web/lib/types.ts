import { z } from "zod";

// The shapes the server answers with, checked where they enter the page.
export const Status = z.enum(["PASS", "FAIL", "BLOCKED", "UNVERIFIABLE", "NOT_RUN"]);
export type Status = z.infer<typeof Status>;

export const AgentAnswer = z.object({
  status: z.enum(["done", "needs_login", "needs_input", "failed"]),
  message: z.string(),
  link: z.string().optional(),
  imported: z.object({ clips: z.number() }).partial().optional(),
  login: z.object({ how: z.string().optional() }).partial().optional(),
  choose: z.object({ runs: z.array(z.string()), info: z.record(z.string(), z.object({ startedAt: z.string().nullable(), status: Status })).optional() }).optional(),
  questions: z.array(z.object({ id: z.string(), text: z.string(), options: z.array(z.string()).optional() })).optional(),
  step: z.enum(["setup", "extract", "testing"]).optional(),
  session: z.string().optional(),
  played: z.object({ key: z.string(), runs: z.array(z.object({ runId: z.string(), journey: z.string().optional(), errors: z.array(z.string()), counts: z.record(z.string(), z.number()) })) }).optional(),
});
export type AgentAnswer = z.infer<typeof AgentAnswer>;

export const AgentTask = z.object({
  id: z.string(), type: z.string(), key: z.string().optional(), inputs: z.object({ key: z.string(), env: z.string(), teams: z.array(z.string()), project: z.string().optional(), locale: z.string().optional() }).optional(), state: z.enum(["running", "finished"]), events: z.array(z.string()), answer: AgentAnswer.nullable(),
});
export type AgentTask = z.infer<typeof AgentTask>;

export const Settings = z.object({
  storage: z.string(), storageTool: z.string(), ticketing: z.string(), ticketingTool: z.string(), titlePrefix: z.string(), locale: z.string(),
  model: z.string(), fetchBudget: z.number(), postBudget: z.number(), playBudget: z.number(), allowedHosts: z.array(z.string()),
  defaults: z.object({ model: z.string(), fetchBudget: z.number(), postBudget: z.number(), playBudget: z.number(), titlePrefix: z.string(), locale: z.string() }),
  range: z.tuple([z.number(), z.number()]),
});
export type Settings = z.infer<typeof Settings>;

// The run being tested right now (written by the skill), and the phases it goes through.
export const Active = z.object({
  key: z.string(), runId: z.string().optional(), journey: z.string().optional(), env: z.string().optional(), params: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  title: z.string().optional(), phase: z.string(), startedAt: z.string(),
  acs: z.array(z.object({ id: z.string(), text: z.string(), journey: z.string().optional(), status: Status.optional(), confidence: z.number().optional() })).optional(),
}).nullable();
export type Active = z.infer<typeof Active>;
export const STEPS = [
  { id: "setup", label: "Setting up", text: "Checks this machine, picks the cassette that matches the environment and confirms it is a test environment." },
  { id: "extract", label: "Reading the ticket", text: "Reads the acceptance criteria from the ticket and lists the ones it will check." },
  { id: "testing", label: "Testing", text: "Drives the browser through each criterion and records a video as the evidence." },
  { id: "publishing", label: "Publishing", text: "Saves the evidence and the report where you chose to keep it, and writes the run summary." },
] as const;

export const Cassettes = z.object({ cassettes: z.array(z.object({ name: z.string(), origin: z.string(), version: z.union([z.string(), z.number()]).nullable(), hosts: z.array(z.string()), valid: z.boolean() })) });
export type CassetteInfo = z.infer<typeof Cassettes>["cassettes"][number];
