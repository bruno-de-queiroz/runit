// runit:flow-helper v2  (the guard hook looks for this marker; keep it)
// The ONLY way to record a test clip. Recording starts and stops inside one call, so model think time never
// ends up in the video.
//
// How to use (see references/execute.md, Recording):
//   1. Compose this file into ~/.runit/runs/<run-id>-<journey-slug>/flow.js with compose-flow. Edit SETTINGS and STEPS only.
//   2. Rehearse: leave SETTINGS.clip = null and run browser_run_code_unsafe { filename: "<abs path of flow.js>" }.
//      Fix and rerun until it returns errors: [].
//   3. Record: set SETTINGS.clip to "<abs ~/.runit/tickets/<KEY>>/<run-id>.webm" and run the same file again.
//      It refuses to record a step that has not run without errors in a rehearsal on this tab.
//   4. Read `next` in the result and do what it says.
// It must stay ONE async function (no require, no imports): the tool evaluates it with `page`.
// It returns { results, errors, clip, next } as JSON. Turn the observed values into run.json steps by hand;
// a result is an observation, not a verdict. While recording, each result has `at` (mm:ss from the clip start).
// Give every step you will report an `id` (any unique string): the result echoes it, and the matching run.json step
// carries it as `flowStep`, so `node scripts/apply-flow-times.mjs <run.json> <result.json> ` fills
// videoTimestamp for you. A merged or reordered step can no longer take another step's time.
//
// Targets are Playwright selectors, for example  role=button[name="Save"]   text=Delete view
//   [data-testid="save-button"]   #some-id   label=Name   (check them in step 2)
//
// Ops (each STEPS entry is an object with `op` plus its arguments):
//   chapter {title, description}            chapter card at the start of each AC (recording only)
//   click {target}                          click the first element matching target
//   fill {target, text}                     replace the value of an input
//   press {key}                             press a key, for example Enter, Escape, Meta+A
//   verify {target, expected?, state?, absent?, label}
//                                           read the element and compare: expected = text it must contain,
//                                           state = enabled|disabled|checked|unchecked, absent = must not be visible.
//                                           A mismatch is returned as passed:false, it is not an error.
//                                           While recording it highlights the element and holds (grace period).
//   hold {ms}                               keep the frame still for ms (recording only; default graceMs)
//   goto {path}                             open baseUrl + path, wait for the app (the cassette sets how long)
//   delay {pattern, ms}                     delay POST responses matching a glob (to force a race)
//   undelay {pattern}                       remove the delay
//   wait {ms}
//   record {}                               start the clip HERE (setup steps before it stay out of the video). Without it the clip starts at step 0
//   stopRecord {}                           end the clip early; later steps run unrecorded
// verify is a check: while recording it ends with a graceMs hold so a viewer can read the result before the next page.
// A client's cassette adds ops (and says which of them are checks) through the block marked cassette:begin below; compose-flow
// puts it there (node scripts/compose-flow.mjs --cassette <name> --out <flow.js>) and prints every op the flow now has.
// Without a cassette the flow has only the ops above.
async (page) => {
  // ---------- SETTINGS (edit) ----------
  const SETTINGS = {
    baseUrl: 'https://HOST/PATH-PREFIX', // the environment URL, without a trailing slash
    clip: null, // null = rehearsal (nothing recorded, no holds). Absolute .webm path = record.
    graceMs: 2500, // how long the video holds on each check
  };
  // ---------- STEPS (edit) ----------
  const STEPS = [
    // { op: 'goto', path: '/items' },
    // { op: 'record' },
    // { op: 'chapter', title: 'A1 short name', description: 'who, scope' },
    // { op: 'verify', id: 'a1-save', target: 'role=button[name="Save"]', state: 'enabled', label: 'A1 Save is enabled' },
  ];

  // ---------- helpers ----------
  const wait = (ms) => page.waitForTimeout(ms);
  let recording = false;
  let recStart = 0;
  const clipTime = () => { const t = Math.max(0, Math.round((Date.now() - recStart) / 1000)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // Grace period: hold the frame on a check, with the checked element outlined and a caption, so a viewer can read it.
  const grace = async (locator, caption, passed) => {
    if (!recording) return;
    let html = '';
    if (locator) {
      await locator.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
      const b = await locator.boundingBox().catch(() => null);
      const color = passed ? '#30a46c' : '#e5484d';
      if (b) html += `<div style="position:absolute;left:${b.x - 4}px;top:${b.y - 4}px;width:${b.width + 8}px;height:${b.height + 8}px;border:3px solid ${color};border-radius:6px;box-sizing:border-box"></div>`;
    }
    if (caption) html += `<div style="position:absolute;left:50%;bottom:24px;transform:translateX(-50%);max-width:80%;padding:10px 16px;border-radius:8px;background:rgba(0,0,0,.8);color:#fff;font:600 16px/1.4 system-ui,sans-serif;white-space:pre-wrap">${esc(caption)}</div>`;
    if (html) await page.screencast.showOverlay(html, { duration: SETTINGS.graceMs });
    else await wait(SETTINGS.graceMs);
  };
  const readElement = (locator) => locator.evaluate((e) => (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName) ? e.value : e.innerText).trim());
  const clickBox = async (locator, dx = 20) => {
    const b = await locator.boundingBox();
    await page.mouse.click(b.x + dx, b.y + b.height / 2);
  };
  let loadWaitMs = 7000; // how long goto waits for the app; the cassette may change it
  const ops = {
    chapter: async ({ title, description }) => {
      if (recording) await page.screencast.showChapter(title, { description });
      return { chapter: title };
    },
    click: async ({ target }) => {
      const matches = await page.locator(target).count();
      await page.locator(target).first().click();
      return { clicked: target, matches };
    },
    fill: async ({ target, text }) => {
      await page.locator(target).first().fill(text);
      return { filled: target, text };
    },
    press: async ({ key }) => {
      await page.keyboard.press(key);
      return { pressed: key };
    },
    verify: async ({ target, expected, state, absent = false, label = target, timeout = 10000 }) => {
      if (state && !['enabled', 'disabled', 'checked', 'unchecked'].includes(state)) throw new Error('verify: state must be enabled, disabled, checked or unchecked');
      const locator = page.locator(target).first();
      const deadline = Date.now() + timeout;
      let seen;
      // Poll until the expectation holds or time runs out (the app may still be loading).
      for (;;) {
        const visible = await locator.isVisible().catch(() => false);
        seen = {
          visible,
          text: visible ? await readElement(locator).catch(() => null) : null,
          enabled: visible ? await locator.isEnabled().catch(() => null) : null,
          checked: visible ? await locator.isChecked().catch(() => null) : null,
        };
        seen.passed = absent
          ? !visible
          : visible &&
            (expected == null || (seen.text ?? '').includes(expected)) &&
            (!state || { enabled: seen.enabled === true, disabled: seen.enabled === false, checked: seen.checked === true, unchecked: seen.checked === false }[state]);
        if (seen.passed || Date.now() > deadline) break;
        await wait(250);
      }
      const shown = absent ? (seen.visible ? 'visible' : 'not visible') : seen.visible ? `${(seen.text ?? '').slice(0, 120)}${state ? ` (${seen.enabled === false ? 'disabled' : 'enabled'}${seen.checked == null ? '' : seen.checked ? ', checked' : ', unchecked'})` : ''}` : 'not visible';
      await grace(seen.visible ? locator : null, `${label}\nseen: ${shown}`, seen.passed);
      return { label, target, expected: expected ?? null, state: state ?? null, absent, observed: seen.text, visible: seen.visible, enabled: seen.enabled, checked: seen.checked, passed: seen.passed };
    },
    hold: async ({ ms = SETTINGS.graceMs }) => {
      if (recording) await wait(ms);
      return { held: recording ? ms : 0 };
    },
    goto: async ({ path }) => {
      await page.goto(SETTINGS.baseUrl + path);
      await wait(loadWaitMs);
      return { url: page.url() };
    },
    delay: async ({ pattern, ms }) => {
      await page.route(pattern, async (route) => {
        if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, ms));
        await route.continue();
      });
      return { delaying: pattern, ms };
    },
    undelay: async ({ pattern }) => {
      await page.unroute(pattern);
      return { undelayed: pattern };
    },
    wait: async ({ ms }) => {
      await wait(ms);
      return { waited: ms };
    },
    record: async () => {
      if (!SETTINGS.clip) return { recording: false };
      try { await page.screencast.stop(); } catch (e) { /* not recording */ }
      // Sharp video without grey bars: record at exactly the size of the frames Chrome sends, measured from one
      // unrecorded probe frame (it can differ from innerWidth by a pixel or two; in tests it was CSS pixels even at
      // devicePixelRatio 2, but the probe asks for up to 2x in case a screen sends more).
      // Playwright never scales frames: a bigger size only adds a grey border, a smaller one makes Chrome shrink them.
      const v = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1 }));
      const scale = Math.max(1, Math.min(v.dpr, 2560 / v.w));
      const jpegSize = (b) => {
        for (let i = 2; i + 9 < b.length; ) {
          if (b[i] !== 0xff) { i++; continue; }
          const m = b[i + 1];
          if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { width: (b[i + 7] << 8) | b[i + 8], height: (b[i + 5] << 8) | b[i + 6] };
          i += 2 + ((b[i + 2] << 8) | b[i + 3]);
        }
        return null;
      };
      let frame = null;
      await page.screencast.start({ size: { width: Math.round(v.w * scale), height: Math.round(v.h * scale) }, quality: 100, onFrame: ({ data }) => { frame = frame || jpegSize(data); } });
      for (let t = 0; !frame && t < 20; t++) await wait(100);
      await page.screencast.stop();
      const size = frame || { width: v.w, height: v.h };
      await page.screencast.start({ path: SETTINGS.clip, size, quality: 100, fps: 25 });
      recording = true;
      recStart = Date.now();
      return { recording: true, size };
    },
    stopRecord: async () => {
      try { await page.screencast.stop(); } catch (e) { /* not recording */ }
      recording = false;
      return { recording: false };
    },
  };

  // ---------- cassette ----------
  // compose-flow replaces the expression between the markers with the cassette's flowHelpers.js. Without a cassette this stays
  // generic: no extra ops, no extra checks.
  const extra = (/*cassette:begin*/ (h) => ({ ops: {}, checks: [], loadWaitMs: 7000 }) /*cassette:end*/)(
    { page, wait, grace, clickBox, SETTINGS, isRecording: () => recording });
  for (const name of Object.keys(extra.ops)) {
    if (ops[name]) throw new Error('cassette op ' + name + ' would replace a core op');
    ops[name] = extra.ops[name];
  }
  if (Number.isFinite(extra.loadWaitMs) && extra.loadWaitMs >= 0 && extra.loadWaitMs <= 60000) loadWaitMs = extra.loadWaitMs;
  const CHECKS = new Set(extra.checks ?? []);

  // ---------- run ----------
  // Steps that do not touch the page need no rehearsal.
  const FREE = new Set(['chapter', 'hold', 'wait', 'record', 'stopRecord']);
  const key = (step) => JSON.stringify(step);
  const known = (page.__runitRehearsed = page.__runitRehearsed || new Set());
  const results = [];
  const errors = [];
  if (SETTINGS.clip) {
    const unknown = STEPS.map((step, i) => ({ i, step })).filter(({ step }) => !FREE.has(step.op) && !known.has(key(step)));
    if (unknown.length) {
      return {
        results,
        errors: unknown.map(({ i, step }) => ({ i, op: step.op, error: 'not rehearsed: this exact step has not run without errors with clip: null on this tab' })),
        clip: null,
        next: 'Nothing was recorded. Set SETTINGS.clip = null, run this file (rehearsal) until errors is [], then set clip again and rerun.',
      };
    }
  }
  try {
    if (SETTINGS.clip && !STEPS.some((st) => st.op === 'record')) await ops.record();
    for (const [i, step] of STEPS.entries()) {
      try {
        if (!ops[step.op]) throw new Error('unknown op ' + step.op);
        const at = recording ? clipTime() : null; // videoTimestamp for run.json
        const out = await ops[step.op](step);
        if (CHECKS.has(step.op)) await grace(null, null);
        results.push({ i, ...(step.id ? { id: step.id } : {}), op: step.op, ...(recording || step.op === 'record' ? { at: at || '00:00' } : {}), ...out });
        if (!SETTINGS.clip) known.add(key(step));
      } catch (e) {
        errors.push({ i, op: step.op, error: String(e.message || e).split('\n')[0] });
        break; // later steps depend on earlier state
      }
    }
  } finally {
    if (recording) { try { await page.screencast.stop(); } catch (e) { /* already stopped */ } }
    recording = false;
  }
  const failed = errors[0] ? `step ${errors[0].i} (${errors[0].op})` : '';
  let next;
  if (!SETTINGS.clip) next = errors.length ? `Rehearsal stopped at ${failed}. Fix that step, then run this file again with clip: null.` : 'Rehearsal passed. Set SETTINGS.clip to "<abs ~/.runit/tickets/<KEY>>/<run-id>.webm" and run this file again to record.';
  else next = errors.length ? `This take is NOT usable. Delete ${SETTINGS.clip}, fix ${failed}, rehearse again with clip: null, then record again under the same name.` : 'Clip recorded. Run node scripts/check-clip.mjs <clip> and read the frame it prints, then turn results into run.json steps.';
  return { results, errors, clip: SETTINGS.clip ? { path: SETTINGS.clip, usable: errors.length === 0 } : null, next };
}
