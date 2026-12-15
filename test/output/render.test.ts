import { describe, it, expect, vi, afterEach } from "vitest";
import { chooseMode, emit } from "../../src/output/render.js";

describe("chooseMode", () => {
  it("forces json when --json", () => expect(chooseMode({ json: true }, true)).toBe("json"));
  it("forces pretty when --pretty", () => expect(chooseMode({ pretty: true }, false)).toBe("pretty"));
  it("pretty on tty by default", () => expect(chooseMode({}, true)).toBe("pretty"));
  it("json when piped by default", () => expect(chooseMode({}, false)).toBe("json"));
});

describe("emit", () => {
  afterEach(() => vi.restoreAllMocks());

  // A batch of large pages can exceed the longest string Node allows, so chunks are never joined.
  it("writes a chunked pretty output one chunk at a time", () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    emit({}, "pretty", () => ["first", "second"]);
    expect(write.mock.calls.map((c) => c[0])).toEqual(["first", "second", "\n"]);
  });

  it("writes a string pretty output as before", () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    emit({}, "pretty", () => "whole");
    expect(write.mock.calls.map((c) => c[0]).join("")).toBe("whole\n");
  });
});
