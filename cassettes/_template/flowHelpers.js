// Client-specific browser operations for the recording flow: one expression, (h) => ({ ops, checks, loadWaitMs }).
// h = { page, wait, grace, clickBox, SETTINGS, isRecording }. ops maps an op name to an async function taking the step object and
// returning what to report. checks lists the ops that end with a hold so a viewer can read the result. loadWaitMs is how long goto
// waits after a page load. Plain functions over `page` only: `cassette validate` refuses anything that reaches outside the page.
(h) => {
  const { page, wait } = h;
  const ops = {
    // example: await a heading, return its text
    // heading: async ({ name }) => ({ text: await page.getByRole('heading', { name }).innerText() }),
  };
  return { ops, checks: [], loadWaitMs: 4000 };
}
