import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Command } from "commander";
import { registerSearch } from "../../src/commands/search.js";
import {
  registerBusinessSearch,
  registerNewsSearch,
  registerPulseSearch,
} from "../../src/commands/verticalSearch.js";
import { registerPlaceSearch } from "../../src/commands/placeSearch.js";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeProgram() {
  const prog = new Command();
  prog
    .name("octen")
    .option("--api-key <key>", "Octen API key")
    .option("--base-url <url>", "API base URL")
    .option("--json", "raw JSON output")
    .option("--pretty", "human-readable output")
    .exitOverride(); // prevent process.exit in tests
  registerSearch(prog);
  registerNewsSearch(prog);
  registerBusinessSearch(prog);
  registerPulseSearch(prog);
  registerPlaceSearch(prog);
  return prog;
}

describe("search command", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let writeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(jsonResponse({
        data: { results: [{ title: "T", url: "https://x.com" }] },
        code: 0,
        msg: "success",
      })),
    );
    writeSpy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls /search with query body and outputs JSON when --json is set", async () => {
    const prog = makeProgram();
    await prog.parseAsync(["node", "octen", "search", "hi", "--json", "--api-key", "k"]);

    // Verify fetch was called with the /search URL
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toContain("/search");

    // Verify request body contains { query: "hi" }
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({ query: "hi" });

    // Verify output is parseable JSON — the raw API envelope is dumped verbatim
    expect(writeSpy).toHaveBeenCalled();
    const captured = writeSpy.mock.calls.map((c) => String(c[0])).join("");
    const parsed = JSON.parse(captured);
    expect(parsed).toMatchObject({ data: { results: [{ title: "T", url: "https://x.com" }] } });
  });

  it("joins an unquoted multi-word query into a single query string", async () => {
    const prog = makeProgram();
    await prog.parseAsync([
      "node", "octen", "search", "openai", "latest", "news",
      "--json", "--api-key", "k",
    ]);

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({ query: "openai latest news" });
  });

  it("news command posts to /news-search, with no topic", async () => {
    const prog = makeProgram();
    await prog.parseAsync(["node", "octen", "news", "breaking", "--json", "--api-key", "k"]);

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({ query: "breaking" });
    expect(body).not.toHaveProperty("topic");
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("/news-search");
  });

  it("passes --count to request body", async () => {
    const prog = makeProgram();
    await prog.parseAsync(["node", "octen", "search", "hi", "--json", "--api-key", "k", "--count", "10"]);

    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({ query: "hi", count: 10 });
  });

  it("passes --language as a top-level array to request body", async () => {
    const prog = makeProgram();
    await prog.parseAsync(["node", "octen", "search", "hi", "--json", "--api-key", "k", "--language", "en,zh"]);

    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({ query: "hi", language: ["en", "zh"] });
  });

  it("omits language from request body when --language is not passed", async () => {
    const prog = makeProgram();
    await prog.parseAsync(["node", "octen", "search", "hi", "--json", "--api-key", "k"]);

    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).not.toHaveProperty("language");
  });

  it("news command passes --language to request body", async () => {
    const prog = makeProgram();
    await prog.parseAsync(["node", "octen", "news", "breaking", "--json", "--api-key", "k", "--language", "ja"]);

    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body).toMatchObject({ query: "breaking", language: ["ja"] });
  });

  // Command output carries no meta, so the request body is the only place to see the wiring.
  it("sends --result-type at the top level of the body, and nothing when it is not passed", async () => {
    await makeProgram().parseAsync(["node", "octen", "search", "hi", "--json", "--api-key", "k", "--result-type", "dynamic"]);
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ query: "hi", result_type: "dynamic" });

    fetchSpy.mockClear();
    await makeProgram().parseAsync(["node", "octen", "search", "hi", "--json", "--api-key", "k"]);
    expect(JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string)).not.toHaveProperty("result_type");
  });

  it("rejects an invalid --result-type before any request", async () => {
    await expect(
      makeProgram().parseAsync(["node", "octen", "search", "hi", "--api-key", "k", "--result-type", "fast"]),
    ).rejects.toThrow("--result-type must be one of: standard, dynamic");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("does not accept --topic", async () => {
    await expect(
      makeProgram().parseAsync(["node", "octen", "search", "hi", "--api-key", "k", "--topic", "news"]),
    ).rejects.toThrow(/unknown option '--topic'/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  // The vertical commands build their options separately, so --result-type must stay unknown there.
  it.each(["news", "business", "pulse", "place"])("octen %s does not accept --result-type", async (cmd) => {
    await expect(
      makeProgram().parseAsync(["node", "octen", cmd, "hi", "--api-key", "k", "--result-type", "dynamic"]),
    ).rejects.toThrow(/unknown option '--result-type'/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects non-integer --count", async () => {
    const prog = makeProgram();
    await expect(
      prog.parseAsync(["node", "octen", "search", "hi", "--count", "abc", "--api-key", "k"]),
    ).rejects.toThrow(/integer/);
    // The error is thrown during option parsing — fetch must NOT have been called
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("search command list and query validation", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ data: { results: [] }, code: 0, msg: "success" }),
    );
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects an empty --include-domains before any request", async () => {
    const prog = makeProgram();
    await expect(
      prog.parseAsync([
        "node", "octen", "search", "hi", "--include-domains", "", "--api-key", "k",
      ]),
    ).rejects.toThrow("--include-domains must contain at least one non-empty value");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("trims --include-domains items and drops interior empties", async () => {
    const prog = makeProgram();
    await prog.parseAsync([
      "node", "octen", "search", "hi", "--json", "--api-key", "k",
      "--include-domains", " a.com, ,b.com ",
    ]);

    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.include_domains).toEqual(["a.com", "b.com"]);
  });

  it("rejects a whitespace-only query before any request", async () => {
    const prog = makeProgram();
    await expect(
      prog.parseAsync(["node", "octen", "search", "   ", "--api-key", "k"]),
    ).rejects.toThrow("query is required");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends a valid query verbatim without trimming it", async () => {
    const prog = makeProgram();
    await prog.parseAsync([
      "node", "octen", "search", " hello world ", "--json", "--api-key", "k",
    ]);

    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.query).toBe(" hello world ");
  });
});
