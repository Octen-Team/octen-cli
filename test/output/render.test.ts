import { describe, it, expect, vi, afterEach } from "vitest";
import { chooseMode, emitChunks } from "../../src/output/render.js";

describe("chooseMode", () => {
  it("forces json when --json", () => expect(chooseMode({ json: true }, true)).toBe("json"));
  it("forces pretty when --pretty", () => expect(chooseMode({ pretty: true }, false)).toBe("pretty"));
  it("pretty on tty by default", () => expect(chooseMode({}, true)).toBe("pretty"));
  it("json when piped by default", () => expect(chooseMode({}, false)).toBe("json"));
});

describe("emitChunks", () => {
  afterEach(() => vi.restoreAllMocks());

  // A batch of large pages can exceed the longest string Node allows, so chunks are never joined.
  it("writes each chunk as it is produced, then a newline", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await emitChunks({}, "pretty", () => ["first", "second"]);
    expect(write.mock.calls.map((c) => c[0])).toEqual(["first", "second", "\n"]);
  });

  // A slow pipe must not make the whole output queue up in memory.
  it("waits for stdout to drain before producing the next chunk", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => false);
    const produced: string[] = [];
    function* chunks() {
      produced.push("a");
      yield "a";
      produced.push("b");
      yield "b";
    }
    const done = emitChunks({}, "pretty", chunks);
    await new Promise((r) => setImmediate(r));
    expect(produced).toEqual(["a"]);
    process.stdout.emit("drain");
    await new Promise((r) => setImmediate(r));
    expect(produced).toEqual(["a", "b"]);
    process.stdout.emit("drain");
    await done;
    expect(write.mock.calls.map((c) => c[0])).toEqual(["a", "b", "\n"]);
  });

  it("writes JSON unchanged in json mode", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await emitChunks({ a: 1 }, "json", () => ["unused"]);
    expect(write.mock.calls.map((c) => c[0]).join("")).toBe(JSON.stringify({ a: 1 }, null, 2) + "\n");
  });
});
