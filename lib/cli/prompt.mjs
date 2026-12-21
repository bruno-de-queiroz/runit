// One yes/no question on the terminal. Only "y" or "yes" (any case) is a yes; anything else, or the stream ending, is a no.
import { createInterface } from "node:readline/promises";

export async function confirm(question, input = process.stdin, output = process.stderr) {
  const rl = createInterface({ input, output, terminal: false });
  try {
    output.write(`${question} [y/N] `);
    const answer = await new Promise((resolve) => { rl.once("line", resolve); rl.once("close", () => resolve("")); });
    return /^y(es)?$/i.test(String(answer).trim());
  } finally { rl.close(); }
}
