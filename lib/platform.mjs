// The only place that branches on the operating system. Every function takes an optional context
// ({ platform, env, home, exists, read }) so each branch is tested on any machine.
import { existsSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";

const ctx = (o = {}) => ({
  platform: o.platform ?? process.platform,
  env: o.env ?? process.env,
  home: o.home ?? homedir(),
  exists: o.exists ?? existsSync,
  read: o.read ?? ((p) => readFileSync(p, "utf8")),
});
const pathOf = (platform) => (platform === "win32" ? win32 : posix);

// os.homedir(), never $HOME: it is unset on Windows and GUI-launched apps.
export const home = (o) => ctx(o).home;

// WSL2: a Linux process whose Windows host owns the browser and the default web browser.
export function isWSL(o) {
  const c = ctx(o);
  if (c.platform !== "linux") return false;
  if (c.env.WSL_DISTRO_NAME) return true;
  try { return /microsoft/i.test(c.read("/proc/version")); } catch { return false; }
}

// Playwright's browser cache: where its ffmpeg build lives.
export function playwrightCache(o) {
  const c = ctx(o), p = pathOf(c.platform);
  return c.env.PLAYWRIGHT_BROWSERS_PATH
    ?? { darwin: p.join(c.home, "Library/Caches/ms-playwright"), win32: p.join(c.env.LOCALAPPDATA ?? "", "ms-playwright") }[c.platform]
    ?? p.join(c.env.XDG_CACHE_HOME || p.join(c.home, ".cache"), "ms-playwright");
}

// Every ffmpeg build in the cache, newest revision first. Older builds may not decode VP9 clips.
export function ffmpegBinaries(o) {
  const cache = playwrightCache(o), p = pathOf(ctx(o).platform);
  try {
    return readdirSync(cache)
      .filter((d) => /^ffmpeg-\d+$/.test(d))
      .sort((a, b) => Number(b.slice(7)) - Number(a.slice(7)))
      .flatMap((d) => readdirSync(p.join(cache, d)).filter((n) => n.startsWith("ffmpeg")).map((n) => p.join(cache, d, n)));
  } catch { return []; }
}
export function ffmpegFound(o) {
  try { return readdirSync(playwrightCache(o)).some((d) => d.startsWith("ffmpeg-")); } catch { return false; }
}

export function chromePaths(o) {
  const c = ctx(o), p = pathOf(c.platform);
  return {
    darwin: ["/Applications/Google Chrome.app"],
    win32: [
      p.join(c.env.PROGRAMFILES ?? "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
      p.join(c.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google\\Chrome\\Application\\chrome.exe"),
      p.join(c.env.LOCALAPPDATA ?? "", "Google\\Chrome\\Application\\chrome.exe"),
    ],
    linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/opt/google/chrome/chrome"],
  }[c.platform] ?? [];
}
export const chromeFound = (o) => chromePaths(o).some(ctx(o).exists);

// The first executable called `name` on PATH (PATHEXT-aware on Windows), or null.
export function which(name, o) {
  const c = ctx(o), p = pathOf(c.platform), win = c.platform === "win32";
  const pathext = (c.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  // On Windows a bare name is a candidate only when it already carries an executable extension (npm also leaves a shell script without one).
  const exts = win ? [...(pathext.some((e) => name.toUpperCase().endsWith(e.toUpperCase())) ? [""] : []), ...pathext] : [""];
  for (const dir of (c.env.PATH ?? c.env.Path ?? "").split(win ? ";" : ":").filter(Boolean))
    for (const ext of exts) {
      const full = p.join(dir, name + ext);
      if (c.exists(full)) return full;
    }
  return null;
}

// npx is a .cmd shim on Windows.
export const npxName = (o) => (ctx(o).platform === "win32" ? "npx.cmd" : "npx");

// Paths in stored data and in matching are posix-style; a backslash path from a Windows machine reads the same.
export const toPosix = (p) => String(p ?? "").replaceAll("\\", "/");
export const baseName = (p) => toPosix(p).split("/").pop();

// The command that opens a web page in the user's browser. Only http(s) URLs: the URL is data, never a shell string.
export function openCommand(url, o) {
  let u;
  try { u = new URL(String(url)); } catch { throw new Error("not an http(s) URL"); }
  if (!/^https?:$/.test(u.protocol) || !/^https?:\/\/[^/\\]/i.test(String(url)) || !u.hostname || /[\s\u0000-\u001f]/.test(String(url))) throw new Error("not an http(s) URL");
  url = u.href;
  const c = ctx(o);
  if (c.platform === "darwin") return { cmd: "open", args: [url] };
  if (c.platform === "win32") return { cmd: "rundll32", args: ["url.dll,FileProtocolHandler", url] };
  if (isWSL(o)) return which("wslview", o) ? { cmd: "wslview", args: [url] } : { cmd: "rundll32.exe", args: ["url.dll,FileProtocolHandler", url] };
  return { cmd: "xdg-open", args: [url] };
}

// A directory link: symlink, or a junction on Windows (needs no admin rights). false when the system refuses.
export function link(target, path, o) {
  try { symlinkSync(target, path, ctx(o).platform === "win32" ? "junction" : "dir"); return true; } catch { return false; }
}
