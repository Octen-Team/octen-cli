import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Command } from "commander";
import { registerSearch } from "../../src/commands/search.js";
import { registerPremierSearch } from "../../src/commands/premierSearch.js";
import { registerBroadSearch } from "../../src/commands/broadSearch.js";
import { registerImageSearch } from "../../src/commands/imageSearch.js";

// The API accepts user_location on /search, /search-premier, /broad-search (search_options) and
// /image-search (checked against production on 2026-12-17), in the shape `octen place` sends.

function makeProgram() {
  const prog = new Command();
  prog.name("octen").option("--api-key <key>").option("--base-url <url>").option("--json").option("--pretty").exitOverride();
  registerSearch(prog);
  registerPremierSearch(prog);
  registerBroadSearch(prog);
  registerImageSearch(prog);
  return prog;
}

const commands = [
  { cmd: "search", path: "/search", loc: (b: any) => b.user_location },
  { cmd: "premier-search", path: "/search-premier", loc: (b: any) => b.user_location },
  { cmd: "broad-search", path: "/broad-search", loc: (b: any) => b.search_options?.user_location },
  { cmd: "image-search", path: "/image-search", loc: (b: any) => b.user_location },
];

describe("--city / --region / --country on the search commands", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ code: 0, msg: "success", data: { results: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function body(args: string[]) {
    await makeProgram().parseAsync(["node", "octen", ...args, "--json", "--api-key", "k"]);
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    return { url: String(url), body: JSON.parse((init as RequestInit).body as string) };
  }

  for (const c of commands) {
    it(`${c.cmd} sends all three as an approximate user_location`, async () => {
      const r = await body([c.cmd, "coffee", "--city", "San Francisco", "--region", "California", "--country", "US"]);
      expect(r.url).toContain(c.path);
      expect(c.loc(r.body)).toEqual({ type: "approximate", city: "San Francisco", region: "California", country: "US" });
      if (c.cmd === "broad-search") expect(r.body).not.toHaveProperty("user_location");
    });

    it(`${c.cmd} sends only type and country for --country alone`, async () => {
      const r = await body([c.cmd, "coffee", "--country", "JP"]);
      expect(c.loc(r.body)).toEqual({ type: "approximate", country: "JP" });
    });

    it(`${c.cmd} sends no user_location without the flags`, async () => {
      const r = await body([c.cmd, "coffee"]);
      expect(r.body).not.toHaveProperty("user_location");
      expect(r.body.search_options ?? {}).not.toHaveProperty("user_location");
    });
  }
});
