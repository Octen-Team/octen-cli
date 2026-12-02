import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OctenAPIError as SdkAPIError } from "@octen.ai/sdk";
import { OctenValidationError, exitCodeFor } from "../../../src/api/errors.js";
import { calls, fixture, makeProgram, respond, run, withId } from "./helpers.js";

let fetchSpy: ReturnType<typeof vi.spyOn>;
let out: string;

beforeEach(() => {
  out = "";
  fetchSpy = vi.spyOn(globalThis, "fetch");
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: any) => {
    out += String(chunk);
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("monitor create", () => {
  it("sends one POST /monitors with the built body and the API key", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("create_topic")));
    await run(["create", "--topic", "q", "--interval", "30d", "--json"]);
    const c = calls(fetchSpy);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ method: "POST", apiKey: "k" });
    expect(c[0].url.pathname).toBe("/monitors");
    expect(c[0].body).toEqual({ type: "topic", topic: { query: "q" }, schedule: { interval: "30d" } });
    expect(JSON.parse(out)).toEqual(fixture("create_topic"));
  });

  it("keeps the webhook secret in JSON output and flags it in pretty output", async () => {
    const withSecret = fixture("create_topic");
    withSecret.data.webhook = { url: "https://example.com/h", secret: fixture("update_rotate").data.webhook.secret };
    fetchSpy.mockImplementation(async () => respond(withSecret));
    await run(["create", "--topic", "q", "--webhook", "https://example.com/h", "--json"]);
    expect(out).toContain(withSecret.data.webhook.secret);
    out = "";
    await run(["create", "--topic", "q", "--webhook", "https://example.com/h", "--pretty"]);
    expect(out).toContain(withSecret.data.webhook.secret);
    expect(out).toMatch(/only shown once/i);
  });
});

describe("monitor list", () => {
  it("sends the filters as query parameters", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("list")));
    await run(["list", "--status", "paused", "--limit", "5", "--json"]);
    const [c] = calls(fetchSpy);
    expect(c.method).toBe("GET");
    expect(c.url.pathname).toBe("/monitors");
    expect(Object.fromEntries(c.url.searchParams)).toEqual({ status: "paused", limit: "5" });
  });

  it("prints one line per monitor and the next cursor", async () => {
    const list = fixture("list");
    list.data.next_cursor = "cursor_abc";
    fetchSpy.mockImplementation(async () => respond(list));
    await run(["list", "--pretty"]);
    for (const m of list.data.monitors) {
      expect(out).toContain(m.monitor_id);
      expect(out).toContain(m.name);
      expect(out).toContain(m.status);
    }
    expect(out).toContain("cursor_abc");
  });

  it("rejects a status that is not a monitor status", async () => {
    await expect(run(["list", "--status", "stopped"])).rejects.toBeInstanceOf(OctenValidationError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("monitor get", () => {
  it("shows why a paused monitor is paused", async () => {
    const get = fixture("get");
    get.data.status = "paused";
    get.data.pause_reason = "insufficient_balance";
    fetchSpy.mockImplementation(async () => respond(get));
    await run(["get", "m1", "--pretty"]);
    expect(calls(fetchSpy)[0].url.pathname).toBe("/monitors/m1");
    expect(out).toContain("insufficient_balance");
  });

  it("adds the code and a hint to a 404, keeping the SDK error class", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("get_404"), 404));
    const err = await run(["get", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(SdkAPIError);
    expect(err.message).toContain("code 404101");
    expect(err.message).toMatch(/does not exist/);
  });

  it("exits 2 on a 401 from the command path", async () => {
    fetchSpy.mockImplementation(async () => respond({ code: 401001, msg: "Invalid API key" }, 401));
    const err = await run(["get", "m1"]).catch((e) => e);
    expect(exitCodeFor(err)).toBe(2);
  });
});

describe("monitor update", () => {
  it("sends one PATCH with only the given fields", async () => {
    fetchSpy.mockImplementation(async () => respond(withId(fixture("update_pause"), "m1")));
    await run(["update", "m1", "--name", "n", "--json"]);
    const c = calls(fetchSpy);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ method: "PATCH", body: { name: "n" } });
    expect(c[0].url.pathname).toBe("/monitors/m1");
  });

  it("looks up the type, then writes --field under it", async () => {
    const page = fixture("get");
    page.data.type = "page";
    fetchSpy.mockResolvedValueOnce(respond(page)).mockResolvedValueOnce(respond(withId(fixture("update_pause"), "m1")));
    await run(["update", "m1", "--field", "price:number", "--json"]);
    const c = calls(fetchSpy);
    expect(c.map((x) => x.method)).toEqual(["GET", "PATCH"]);
    expect(c[1].body).toEqual({ page: { output_schema: [{ field_name: "price", field_type: "number" }] } });
  });

  it("rejects a topic-only option on a page monitor without sending a PATCH", async () => {
    const page = fixture("get");
    page.data.type = "page";
    fetchSpy.mockImplementation(async () => respond(page));
    await expect(run(["update", "m1", "--include-domains", "a.com"])).rejects.toBeInstanceOf(OctenValidationError);
    expect(calls(fetchSpy).map((x) => x.method)).toEqual(["GET"]);
  });

  it("flags the rotated secret in pretty output", async () => {
    fetchSpy.mockImplementation(async () => respond(withId(fixture("update_rotate"), "m1")));
    await run(["update", "m1", "--rotate-secret", "--pretty"]);
    expect(calls(fetchSpy)[0].body).toEqual({ webhook: { rotate_secret: true } });
    expect(out).toMatch(/only shown once/i);
  });

  it("documents the 5-minute minimum interval (API reference, checked live 2026-12-02: 5m ok, 4m 400104)", () => {
    const monitor = makeProgram().commands.find((c) => c.name() === "monitor")!;
    for (const name of ["create", "update"]) {
      const help = monitor.commands.find((c) => c.name() === name)!.helpInformation();
      expect(help).toMatch(/--interval[\s\S]*5m-59m/);
      expect(help).toMatch(/--cron[\s\S]*5 minutes/);
    }
  });

  it("says in its help that --metadata replaces the existing pairs", () => {
    const update = makeProgram().commands.find((c) => c.name() === "monitor")!.commands.find((c) => c.name() === "update")!;
    expect(update.helpInformation()).toMatch(/--metadata[\s\S]*replac/i);
  });

  it("says in its help that --email on update replaces the recipients", () => {
    const update = makeProgram().commands.find((c) => c.name() === "monitor")!.commands.find((c) => c.name() === "update")!;
    expect(update.helpInformation()).toMatch(/--email[^\n]*\n?[^-]*replaces/i);
  });
});

describe("monitor pause and resume", () => {
  it("send the status", async () => {
    fetchSpy.mockResolvedValueOnce(respond(withId(fixture("update_pause"), "m1")));
    await run(["pause", "m1", "--json"]);
    const active = withId(fixture("update_pause"), "m1");
    active.data.status = "active";
    fetchSpy.mockResolvedValueOnce(respond(active));
    await run(["resume", "m1", "--json"]);
    expect(calls(fetchSpy).map((c) => [c.method, c.url.pathname, c.body])).toEqual([
      ["PATCH", "/monitors/m1", { status: "paused" }],
      ["PATCH", "/monitors/m1", { status: "active" }],
    ]);
  });
});
