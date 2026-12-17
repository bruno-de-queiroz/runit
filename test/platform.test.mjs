import assert from "node:assert/strict";
import { test } from "node:test";
import { baseName, chromePaths, isWSL, openCommand, playwrightCache, toPosix, which } from "../lib/platform.mjs";

const mac = { platform: "darwin", home: "/Users/a", env: {} };
// read: a plain Linux kernel, so the tests do not depend on the machine they run on (WSL reports a Microsoft kernel)
const lin = { platform: "linux", home: "/home/a", env: {}, read: () => "Linux version 6.1.0-generic" };
const win = { platform: "win32", home: "C:\\Users\\a", env: { LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" } };

test("playwright cache per platform, and the env override", () => {
  assert.equal(playwrightCache(mac), "/Users/a/Library/Caches/ms-playwright");
  assert.equal(playwrightCache(lin), "/home/a/.cache/ms-playwright");
  assert.equal(playwrightCache(win), "C:\\Users\\a\\AppData\\Local\\ms-playwright");
  assert.equal(playwrightCache({ ...lin, env: { PLAYWRIGHT_BROWSERS_PATH: "/x" } }), "/x");
});

test("chrome paths per platform", () => {
  assert.deepEqual(chromePaths(mac), ["/Applications/Google Chrome.app"]);
  assert.ok(chromePaths(win).every((p) => p.endsWith("chrome.exe")));
  assert.ok(chromePaths(lin).includes("/usr/bin/google-chrome"));
  assert.deepEqual(chromePaths({ platform: "freebsd", env: {} }), []);
});

test("WSL is a linux with WSL_DISTRO_NAME or a microsoft kernel", () => {
  assert.equal(isWSL({ ...lin, env: { WSL_DISTRO_NAME: "Ubuntu" } }), true);
  assert.equal(isWSL({ ...lin, read: () => "Linux version 5.15.0-microsoft-standard-WSL2" }), true);
  assert.equal(isWSL({ ...lin, read: () => "Linux version 6.1.0-generic" }), false);
  assert.equal(isWSL({ ...lin, read: () => { throw new Error("no /proc"); } }), false);
  assert.equal(isWSL({ ...mac, env: { WSL_DISTRO_NAME: "x" } }), false);
});

test("which walks PATH, and PATHEXT on Windows", () => {
  const has = new Set(["/opt/bin/node", "C:\\tools\\gws.CMD"]);
  const exists = (p) => has.has(p);
  assert.equal(which("node", { ...lin, env: { PATH: "/usr/bin:/opt/bin" }, exists }), "/opt/bin/node");
  assert.equal(which("nope", { ...lin, env: { PATH: "/usr/bin:/opt/bin" }, exists }), null);
  assert.equal(which("gws", { ...win, env: { PATH: "C:\\x;C:\\tools", PATHEXT: ".EXE;.CMD" }, exists }), "C:\\tools\\gws.CMD");
  assert.equal(which("node", { ...lin, env: {}, exists }), null);
  // npm leaves an extensionless shell script beside gws.cmd on Windows; it must not win
  const both = new Set(["c:\\npm\\gws", "c:\\npm\\gws.cmd"]); // Windows paths are case-insensitive
  const ci = (p) => both.has(p.toLowerCase());
  assert.equal(which("gws", { ...win, env: { PATH: "C:\\npm", PATHEXT: ".EXE;.CMD" }, exists: ci }).toLowerCase(), "c:\\npm\\gws.cmd");
  assert.equal(which("gws.cmd", { ...win, env: { PATH: "C:\\npm", PATHEXT: ".EXE;.CMD" }, exists: ci }).toLowerCase(), "c:\\npm\\gws.cmd");
});

test("backslash and slash paths read the same", () => {
  assert.equal(toPosix("a\\b\\c.webm"), "a/b/c.webm");
  assert.equal(baseName("C:\\runs\\x\\clip.webm"), "clip.webm");
  assert.equal(baseName("/runs/x/clip.webm"), "clip.webm");
  assert.equal(baseName(undefined), "");
});

test("open command per platform; only http(s) URLs", () => {
  const url = "http://127.0.0.1:4173/";
  assert.deepEqual(openCommand(url, mac), { cmd: "open", args: [url] });
  assert.deepEqual(openCommand(url, lin), { cmd: "xdg-open", args: [url] });
  assert.equal(openCommand(url, win).cmd, "rundll32");
  const wsl = { ...lin, env: { WSL_DISTRO_NAME: "U", PATH: "/bin" } };
  assert.equal(openCommand(url, { ...wsl, exists: (p) => p === "/bin/wslview" }).cmd, "wslview");
  assert.equal(openCommand(url, { ...wsl, exists: () => false }).cmd, "rundll32.exe");
  // several query parameters are fine: the URL is passed as one argument, never through a shell
  assert.deepEqual(openCommand("http://127.0.0.1:4173/?a=1&b=2|3", mac).args, ["http://127.0.0.1:4173/?a=1&b=2|3"]);
  for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "http:///etc/passwd", "http://x/ y", "http://x/\n", "not a url"]) assert.throws(() => openCommand(bad, mac), /http/);
});
