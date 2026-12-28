import type { Settings } from "./types";

// The settings page is this list, rendered. A new setting is one more entry (and the server's applySettings).
export type SettingField = { name: keyof Pick<Settings, "model" | "fetchBudget" | "postBudget" | "playBudget" | "storage" | "ticketing" | "ticketingTool" | "titlePrefix">; label: string; hint: (s: Settings) => string; money?: boolean; maxLength?: number };
export type SettingSection = { title: string; fields: SettingField[]; footer?: (s: Settings) => string };

export const SETTINGS: SettingSection[] = [
  { title: "Background agent", footer: (s) => `Each budget is between $${s.range[0]} and $${s.range[1]}.`, fields: [
    { name: "model", label: "Model", hint: (s) => `Default ${s.defaults.model}. An alias or a full model id.`, maxLength: 60 },
    { name: "fetchBudget", label: "Import and restore", hint: () => "A run spends at most this much. It is a cap, not a price.", money: true },
    { name: "postBudget", label: "Posting", hint: () => "A posted summary spends at most this much.", money: true },
    { name: "playBudget", label: "Play (dry run)", hint: () => "A play run spends at most this much per turn. It is a cap, not a price.", money: true },
  ] },
  { title: "Storage", fields: [
    { name: "storage", label: "Evidence goes to", hint: () => "Type local to keep it on this machine, or paste an https folder link." },
  ] },
  { title: "Tickets", fields: [
    { name: "ticketing", label: "Ticket system", hint: () => "Type none, or paste the https address of your ticket system." },
    { name: "ticketingTool", label: "Reach it with", hint: () => "How the agent reaches it: mcp:<server name> or cli:<command>." },
  ] },
  { title: "Reports", footer: (s) => (s.allowedHosts.length ? `Allowed hosts: ${s.allowedHosts.join(", ")} (change them with /runit:setup). Evidence is only sent to these hosts.` : "No allowed hosts yet. Add them with /runit:setup."), fields: [
    { name: "titlePrefix", label: "Title prefix", hint: () => "Put before the title of every report. Optional." },
  ] },
];
