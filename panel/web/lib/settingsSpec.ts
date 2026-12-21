import type { Settings } from "./types";

// The settings page is this list, rendered. A new setting is one more entry (and the server's applySettings).
export type SettingField = { name: keyof Pick<Settings, "model" | "fetchBudget" | "postBudget" | "playBudget" | "storage" | "storageTool" | "ticketing" | "ticketingTool" | "titlePrefix" | "locale">; label: string; hint: (s: Settings) => string; money?: boolean; maxLength?: number };
export type SettingSection = { title: string; fields: SettingField[]; footer?: (s: Settings) => string };

export const SETTINGS: SettingSection[] = [
  { title: "Background agent", footer: (s) => `Budgets: ${s.range[0]} to ${s.range[1]} per run.`, fields: [
    { name: "model", label: "Model", hint: (s) => `Default ${s.defaults.model}. An alias or a full model id.`, maxLength: 60 },
    { name: "fetchBudget", label: "Import and restore", hint: () => "A run spends at most this much. It is a cap, not a price.", money: true },
    { name: "postBudget", label: "Posting", hint: () => "A posted summary spends at most this much.", money: true },
    { name: "playBudget", label: "Play (dry run)", hint: () => "A play run spends at most this much per turn. It is a cap, not a price.", money: true },
  ] },
  { title: "Storage", fields: [
    { name: "storage", label: "Evidence goes to", hint: () => "local, or an https folder link" },
    { name: "storageTool", label: "Publish with", hint: () => "mcp:<name> or cli:<command>" },
  ] },
  { title: "Tickets", fields: [
    { name: "ticketing", label: "Ticket system", hint: () => "none, or an https address" },
    { name: "ticketingTool", label: "Reach it with", hint: () => "mcp:<name> or cli:<command>" },
  ] },
  { title: "Reports", footer: (s) => (s.allowedHosts.length ? `Allowed hosts: ${s.allowedHosts.join(", ")} (change with /runit:setup).` : "No allowed hosts yet (add with /runit:setup)."), fields: [
    { name: "titlePrefix", label: "Title prefix", hint: () => "" },
    { name: "locale", label: "Locale", hint: () => "like en or pt-BR", maxLength: 20 },
  ] },
];
