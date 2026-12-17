#!/usr/bin/env node
// SessionStart: one line when a newer runit is known. Reads the answer `doctor` saved; asks nobody, so it can never slow a session.
import { isMain } from "../lib/is-main.mjs";
import { readNotice } from "../lib/update.mjs";

if (isMain(import.meta.url)) {
  try { const n = readNotice(); if (n) console.log(n); } catch { /* a notice is never worth failing a session */ }
}
