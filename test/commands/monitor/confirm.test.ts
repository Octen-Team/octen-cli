import { describe, expect, it } from "vitest";
import { PassThrough } from "node:stream";
import { confirm } from "../../../src/commands/monitor/confirm.js";

describe("confirm", () => {
  it("answers no when input ends without an answer (Ctrl-D)", async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const answer = confirm("Delete? ", { input, output });
    input.end();
    await expect(answer).resolves.toBe(false);
  });

  it("answers yes only for y or yes", async () => {
    for (const [typed, expected] of [["y\n", true], ["YES\n", true], ["n\n", false], ["\n", false]] as const) {
      const input = new PassThrough();
      const answer = confirm("Delete? ", { input, output: new PassThrough() });
      input.write(typed);
      await expect(answer).resolves.toBe(expected);
    }
  });
});
