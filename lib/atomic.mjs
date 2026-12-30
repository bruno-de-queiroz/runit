// Writes a file whole or not at all: the text goes into a new file beside it, under a name no other write uses (so two writers
// never share one), which is then renamed over it. A crash never leaves half a file, and the temporary file is created fresh
// (never written through something already at that name).
import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function writeAtomic(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}-${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, data, { flag: "wx" });
    renameSync(tmp, path);
  } catch (e) { rmSync(tmp, { force: true }); throw e; }
  return path;
}
