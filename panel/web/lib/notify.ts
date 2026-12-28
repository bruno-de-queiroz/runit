// A desktop notification (the browser's own) for when the agent needs the runner or has finished, shown only while this tab is not the one in front.
// Permission is asked once, when a task starts; without it, or where notifications do not exist, nothing happens and the page itself still says it all.
const supported = () => typeof Notification !== "undefined";

export function askNotifyPermission() {
  try { if (supported() && Notification.permission === "default") void Notification.requestPermission(); } catch { /* blocked */ }
}

// Chrome only shows its permission prompt for sure after a click or a key press, so the first one anywhere on the page asks (once, and only while undecided).
export function askOnFirstGesture() {
  if (!supported() || Notification.permission !== "default") return () => {};
  const ask = () => askNotifyPermission();
  const opts = { once: true, capture: true } as const;
  document.addEventListener("pointerdown", ask, opts); document.addEventListener("keydown", ask, opts);
  return () => { document.removeEventListener("pointerdown", ask, opts); document.removeEventListener("keydown", ask, opts); };
}

export function notifyAway(title: string, body: string, tag: string, onClick: () => void) {
  try {
    if (!supported() || Notification.permission !== "granted" || document.hasFocus()) return;
    const n = new Notification(title, { body: body.slice(0, 200), tag });
    n.onclick = () => { window.focus(); n.close(); onClick(); };
  } catch { /* blocked */ }
}
