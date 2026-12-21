import { test } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { confirm } from "../lib/cli/prompt.mjs";

const ask = async (text) => {
  const input = new PassThrough(), output = new PassThrough();
  const p = confirm("Delete?", input, output);
  if (text !== null) input.write(text);
  input.end();
  return p;
};

test("only y or yes is a yes", async () => {
  for (const t of ["y\n", "YES\n", " yes \n"]) assert.equal(await ask(t), true, t);
  for (const t of ["\n", "n\n", "yep\n", "ok\n", null]) assert.equal(await ask(t), false, String(t));
});
