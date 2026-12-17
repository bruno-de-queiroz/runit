// True when the module at `metaUrl` is the script node was started with. Compares real paths, so it still works when the
// plugin folder is reached through a symlink (the plain `import.meta.url === pathToFileURL(argv[1])` check fails silently there).
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function isMain(metaUrl, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return realpathSync(fileURLToPath(metaUrl)) === realpathSync(argv1); } catch { return false; }
}
