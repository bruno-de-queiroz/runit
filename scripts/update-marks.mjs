#!/usr/bin/env node
// Regenerates panel/marks.json: the brand marks the dashboard shows beside links, chosen by the provider name the agent recorded.
// The marks come from the SVG Logos set (CC0) served by Iconify, which covers storage and ticketing tools alike. This is a
// maintainer tool: the dashboard itself never goes online, it only reads the committed file.
// To support another provider, add its icon name to ICONS (browse https://icon-sets.iconify.design/logos/) and run this again.
import { writeFileSync } from "node:fs";

const SET = "logos";
const ICONS = [
  // where evidence is stored
  "google-drive", "aws-s3", "cloudflare-icon", "dropbox", "box", "microsoft-onedrive", "microsoft-azure", "google-cloud", "github-icon", "gitlab-icon", "bitbucket",
  // where tickets live
  "jira", "trello", "linear-icon", "asana-icon", "clickup-icon", "notion-icon", "confluence", "airtable", "basecamp", "todoist", "zendesk", "monday", "youtrack", "shortcut",
];
// Names an agent is likely to record that differ from the icon's own name (after lower-casing and dropping punctuation).
const ALIASES = { drive: "google-drive", gdrive: "google-drive", s3: "aws-s3", amazons3: "aws-s3", r2: "cloudflare-icon", cloudflarer2: "cloudflare-icon", onedrive: "microsoft-onedrive", azure: "microsoft-azure", azureblob: "microsoft-azure", gcs: "google-cloud", googlecloudstorage: "google-cloud", atlassianjira: "jira", mondaycom: "monday" };

const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const res = await fetch(`https://api.iconify.design/${SET}.json?icons=${ICONS.join(",")}`);
if (!res.ok) throw new Error(`Iconify answered ${res.status}`);
const data = await res.json();
const missing = ICONS.filter((n) => !data.icons?.[n]);
if (missing.length) throw new Error(`not in the ${SET} set: ${missing.join(", ")}`);

const icons = {}, aliases = {};
for (const name of ICONS) {
  const { body, width = data.width, height = data.height } = data.icons[name];
  // The dashboard injects these as raw SVG: only drawing elements are accepted.
  if (/<script|<foreignObject|\son\w+\s*=|href\s*=\s*["'](?!#)|javascript:/i.test(body)) throw new Error(`${name}: the icon contains something that is not plain drawing`);
  icons[name] = { body, width, height };
  aliases[key(name.replace(/-icon$/, ""))] = name;
}
for (const [a, name] of Object.entries(ALIASES)) aliases[a] = name;
writeFileSync(new URL("../panel/marks.json", import.meta.url), JSON.stringify({ source: `Iconify "${SET}" (SVG Logos, CC0)`, aliases, icons }) + "\n");
console.log(`wrote ${ICONS.length} marks`);
