// The installed plugin's version (.claude-plugin/plugin.json), for the dashboard's stale-server check and the update notice.
import { readFileSync } from "node:fs";

export const pluginVersion = () => JSON.parse(readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url), "utf8")).version;
