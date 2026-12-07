import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OctenCancelledError, OctenValidationError, exitCodeFor } from "../../../src/api/errors.js";
import { calls, fixture, respond, run, withId } from "./helpers.js";

const confirmMock = vi.hoisted(() => vi.fn<(q: string) => Promise<boolean>>());
vi.mock("../../../src/commands/monitor/confirm.js", () => ({ confirm: confirmMock }));

let fetchSpy: ReturnType<typeof vi.spyOn>;
let out: string;
const tty = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY, stderr: process.stderr.isTTY };

function setTTY(on: boolean) {
  Object.defineProperty(process.stdin, "isTTY", { value: on, configurable: true });
  Object.defineProperty(process.stdout, "isTTY", { value: on, configurable: true });
  Object.defineProperty(process.stderr, "isTTY", { value: on, configurable: true });
}

beforeEach(() => {
  out = "";
  confirmMock.mockReset();
  fetchSpy = vi.spyOn(globalThis, "fetch");
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: any) => {
    out += String(chunk);
    return true;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(process.stdin, "isTTY", { value: tty.stdin, configurable: true });
  Object.defineProperty(process.stdout, "isTTY", { value: tty.stdout, configurable: true });
  Object.defineProperty(process.stderr, "isTTY", { value: tty.stderr, configurable: true });
});

describe("monitor delete", () => {
  it("refuses without --yes when not interactive, sending nothing", async () => {
    setTTY(false);
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(OctenValidationError);
    expect(err.message).toMatch(/--yes/);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(confirmMock).not.toHaveBeenCalled();
  });

  it("shows the monitor and does not delete when the answer is no", async () => {
    setTTY(true);
    const get = fixture("get");
    get.data.monitor_id = "m1";
    fetchSpy.mockImplementation(async () => respond(get));
    confirmMock.mockResolvedValue(false);
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(OctenCancelledError);
    expect(err.message).toBe("Cancelled.");
    expect(exitCodeFor(err)).toBe(1);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET"]);
  });

  it("deletes after a yes, and the question names the monitor", async () => {
    setTTY(true);
    const get = fixture("get");
    get.data.monitor_id = "m1";
    fetchSpy
      .mockResolvedValueOnce(respond(get))
      .mockResolvedValueOnce(respond(get))
      .mockResolvedValueOnce(respond(withId(fixture("delete"), "m1")));
    confirmMock.mockResolvedValue(true);
    await run(["delete", "m1", "--json"]);
    expect(calls(fetchSpy).map((c) => [c.method, c.url.pathname])).toEqual([
      ["GET", "/monitors/m1"],
      ["GET", "/monitors/m1"],
      ["DELETE", "/monitors/m1"],
    ]);
    const question = confirmMock.mock.calls[0][0];
    expect(question).toContain(get.data.name);
    expect(question).toContain(get.data.monitor_id);
  });

  it("deletes straight away with --yes", async () => {
    setTTY(true);
    fetchSpy.mockImplementation(async () => respond(withId(fixture("delete"), "m1")));
    await run(["delete", "m1", "--yes", "--json"]);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["DELETE"]);
    expect(confirmMock).not.toHaveBeenCalled();
  });
});

describe("monitor trigger", () => {
  it("posts to the trigger path without a body", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("trigger")));
    await run(["trigger", "m1", "--json"]);
    const [c] = calls(fetchSpy);
    expect([c.method, c.url.pathname, c.body]).toEqual(["POST", "/monitors/m1/trigger", undefined]);
  });

  it("explains 409103 and warns after a 5xx that the run may have started", async () => {
    fetchSpy.mockImplementation(async () => respond({ code: 409103, msg: "Monitor is paused" }, 409));
    const paused = await run(["trigger", "m1"]).catch((e) => e);
    expect(paused.message).toContain("code 409103");
    expect(paused.message).toMatch(/resume/);
    fetchSpy.mockImplementation(async () => respond({ code: 500001, msg: "internal error" }, 500));
    const failed = await run(["trigger", "m1"]).catch((e) => e);
    // A queued run shows in runs, not in the monitor's last_run, until it finishes.
    expect(failed.message).toMatch(/octen monitor runs m1/);
    expect(calls(fetchSpy).filter((c) => c.url.pathname.endsWith("/trigger"))).toHaveLength(2);
  });
});

describe("monitor runs, run and events", () => {
  it("maps the runs filters", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("list_runs")));
    await run(["runs", "m1", "--status", "completed", "--only-changed", "--order-by", "time_asc", "--json"]);
    const [c] = calls(fetchSpy);
    expect(c.url.pathname).toBe("/monitors/m1/runs");
    expect(Object.fromEntries(c.url.searchParams)).toEqual({ status: "completed", only_changed: "true", order_by: "time_asc" });
  });

  it("sends only_notified, alone or together with only_changed", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("list_runs")));
    await run(["runs", "m1", "--only-notified", "--json"]);
    await run(["runs", "m1", "--only-changed", "--only-notified", "--json"]);
    const [alone, both] = calls(fetchSpy);
    expect(Object.fromEntries(alone.url.searchParams)).toEqual({ only_notified: "true" });
    expect(Object.fromEntries(both.url.searchParams)).toEqual({ only_changed: "true", only_notified: "true" });
  });

  it("does not accept --only-changes", async () => {
    const failed = await run(["runs", "m1", "--only-changes", "--json"]).catch((e) => e);
    expect(failed.message).toMatch(/unknown option '--only-changes'/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("gets one run", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("get_run")));
    await run(["run", "m1", "r1", "--json"]);
    expect(calls(fetchSpy)[0].url.pathname).toBe("/monitors/m1/runs/r1");
  });

  it("maps the events filters", async () => {
    fetchSpy.mockImplementation(async () => respond(fixture("list_events")));
    await run(["events", "m1", "--run", "r1", "--limit", "20", "--json"]);
    const [c] = calls(fetchSpy);
    expect(c.url.pathname).toBe("/monitors/m1/events");
    expect(Object.fromEntries(c.url.searchParams)).toEqual({ run_id: "r1", limit: "20" });
  });

  it("prints changed fields with their previous and current values", async () => {
    const events = fixture("list_events");
    events.data.events[0].changed = { price: { previous: 120, current: 99, changed: true } };
    fetchSpy.mockImplementation(async () => respond(events));
    await run(["events", "m1", "--pretty"]);
    expect(out).toContain(events.data.events[0].title);
    expect(out).toMatch(/price.*120.*99/);
  });

  it("prints runs one per line with their counts", async () => {
    const runs = fixture("list_runs");
    fetchSpy.mockImplementation(async () => respond(runs));
    await run(["runs", "m1", "--pretty"]);
    for (const r of runs.data.runs) {
      expect(out).toContain(r.run_id);
      expect(out).toContain(r.status);
    }
  });
});

describe("review fixes", () => {
  it("refuses to delete when stderr is not a terminal, since the prompt would be invisible", async () => {
    setTTY(true);
    Object.defineProperty(process.stderr, "isTTY", { value: false, configurable: true });
    try {
      const err = await run(["delete", "m1"]).catch((e) => e);
      expect(err).toBeInstanceOf(OctenValidationError);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(process.stderr, "isTTY", { value: tty.stderr, configurable: true });
    }
  });

  it("escapes control characters in event titles", async () => {
    const events = fixture("list_events");
    events.data.events[0].title = "evil\u001b[2Jtitle";
    fetchSpy.mockImplementation(async () => respond(events));
    await run(["events", "m1", "--pretty"]);
    expect(out).not.toContain("\u001b[2J");
    expect(out).toContain("evil");
  });
});

describe("delete lookup must identify the monitor", () => {
  it("refuses when the lookup returns another monitor, without asking or deleting", async () => {
    setTTY(true);
    const other = fixture("get");
    other.data.monitor_id = "mon_SOMETHINGELSE";
    fetchSpy.mockImplementation(async () => respond(other));
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(OctenValidationError);
    expect(confirmMock).not.toHaveBeenCalled();
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET"]);
  });
  it("refuses when the lookup returns no monitor data", async () => {
    setTTY(true);
    fetchSpy.mockImplementation(async () => respond({ code: 0, msg: "success", request_id: "r", data: {} }));
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeDefined();
    expect(confirmMock).not.toHaveBeenCalled();
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET"]);
  });
});

describe("delete rechecks the monitor after confirmation", () => {
  it("does not delete when the monitor changed while the prompt was open", async () => {
    setTTY(true);
    const before = fixture("get");
    before.data.monitor_id = "m1";
    const after = fixture("get");
    after.data.monitor_id = "m1";
    after.data.name = "renamed meanwhile";
    fetchSpy.mockResolvedValueOnce(respond(before)).mockResolvedValueOnce(respond(after));
    confirmMock.mockResolvedValue(true);
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(OctenValidationError);
    expect(err.message).toMatch(/changed/);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET", "GET"]);
  });
  it("does not delete when the recheck fails", async () => {
    setTTY(true);
    const before = fixture("get");
    before.data.monitor_id = "m1";
    fetchSpy.mockResolvedValueOnce(respond(before)).mockResolvedValueOnce(respond(fixture("get_404"), 404));
    confirmMock.mockResolvedValue(true);
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeDefined();
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET", "GET"]);
  });
});

describe("round 9 fixes", () => {
  it("rejects extra arguments to delete without sending anything", async () => {
    setTTY(false);
    const err = await run(["delete", "mon_a", "mon_b", "--yes"]).catch((e) => e);
    expect(err).toBeDefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("treats a trigger reply without a run_id as uncertain", async () => {
    fetchSpy.mockImplementation(async () => respond({ code: 0, msg: "success", request_id: "r", data: {} }));
    const err = await run(["trigger", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(exitCodeFor(err)).toBe(1);
    expect(err.message).toMatch(/octen monitor runs m1/);
  });

  it("treats a create reply without a monitor_id as uncertain", async () => {
    fetchSpy.mockImplementation(async () => respond({ code: 0, msg: "success", request_id: "r", data: {} }));
    const err = await run(["create", "--topic", "q"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/may already have taken effect/);
  });
});

describe("round 10 fixes", () => {
  it("fails a rotation whose reply has no new secret", async () => {
    const reply = fixture("update_rotate");
    reply.data.monitor_id = "m1";
    delete reply.data.webhook.secret;
    fetchSpy.mockImplementation(async () => respond(reply));
    const err = await run(["update", "m1", "--rotate-secret"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/secret/);
    expect(exitCodeFor(err)).toBe(1);
  });

  it("fails a delete whose reply names another monitor", async () => {
    fetchSpy.mockImplementation(async () => respond({ code: 0, msg: "success", request_id: "r", data: { monitor_id: "mon_other", status: "deleted" } }));
    const err = await run(["delete", "m1", "--yes"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/may already have taken effect/);
  });

  it("fails an update whose reply names another monitor", async () => {
    const reply = fixture("update_pause");
    reply.data.monitor_id = "mon_other";
    fetchSpy.mockImplementation(async () => respond(reply));
    const err = await run(["pause", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
  });
});

describe("round 11 fixes", () => {
  it("fails a webhook create whose reply has no secret, naming the new monitor", async () => {
    const reply = fixture("create_topic");
    reply.data.webhook = { url: "https://example.com/h" };
    fetchSpy.mockImplementation(async () => respond(reply));
    const err = await run(["create", "--topic", "q", "--webhook", "https://example.com/h"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toContain(reply.data.monitor_id);
    expect(err.message).toMatch(/rotate/i);
    expect(exitCodeFor(err)).toBe(1);
  });

  it("does not delete when the name changed only in whitespace while the prompt was open", async () => {
    setTTY(true);
    const before = withId(fixture("get"), "m1");
    before.data.name = "Daily report";
    const after = withId(fixture("get"), "m1");
    after.data.name = "Daily\treport";
    fetchSpy.mockResolvedValueOnce(respond(before)).mockResolvedValueOnce(respond(after));
    confirmMock.mockResolvedValue(true);
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(OctenValidationError);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET", "GET"]);
  });

  it("explains that an unknown rotation may already have invalidated the old secret", async () => {
    const reply = withId(fixture("update_rotate"), "m1");
    delete reply.data.webhook.secret;
    fetchSpy.mockImplementation(async () => respond(reply));
    const missing = await run(["update", "m1", "--rotate-secret"]).catch((e) => e);
    expect(missing.message).toMatch(/old secret may already be invalid/i);
    fetchSpy.mockImplementation(async () => respond({ code: 500001, msg: "internal error" }, 500));
    const failed = await run(["update", "m1", "--rotate-secret"]).catch((e) => e);
    expect(failed.message).toMatch(/old secret may already be invalid/i);
  });

  it("explains how to recover the secret when a webhook URL update has an unknown outcome", async () => {
    fetchSpy
      .mockResolvedValueOnce(respond(withId(fixture("get"), "m1")))
      .mockImplementation(async () => respond({ code: 500001, msg: "internal error" }, 500));
    const err = await run(["update", "m1", "--webhook", "https://example.com/h"]).catch((e) => e);
    expect(err.message).toMatch(/newly added/i);
    expect(err.message).toMatch(/--rotate-secret/);
    expect(calls(fetchSpy).filter((c) => c.method === "PATCH")).toHaveLength(1);
  });

  it("fails when update --webhook adds the first webhook and the reply has no secret", async () => {
    const reply = withId(fixture("update_add_webhook"), "m1");
    delete reply.data.webhook.secret;
    fetchSpy.mockResolvedValueOnce(respond(withId(fixture("get"), "m1"))).mockResolvedValueOnce(respond(reply));
    const err = await run(["update", "m1", "--webhook", "https://example.com/h"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/--rotate-secret/);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET", "PATCH"]);
  });

  it("applies the same secret check when the webhook URL comes from --params", async () => {
    const reply = withId(fixture("update_add_webhook"), "m1");
    delete reply.data.webhook.secret;
    fetchSpy.mockResolvedValueOnce(respond(withId(fixture("get"), "m1"))).mockResolvedValueOnce(respond(reply));
    const err = await run(["update", "m1", "--params", '{"webhook":{"url":"https://example.com/h"}}']).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/--rotate-secret/);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET", "PATCH"]);
  });

  it("tells the user to find the monitor and rotate when a webhook create has an unknown outcome", async () => {
    fetchSpy.mockImplementation(async () => respond({ code: 500001, msg: "internal error" }, 500));
    const err = await run(["create", "--topic", "q", "--webhook", "https://example.com/h"]).catch((e) => e);
    expect(err.message).toMatch(/do not create it again/i);
    expect(err.message).toMatch(/--rotate-secret/);
    expect(calls(fetchSpy).filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("asks to check the URL first when a combined URL change and rotation has an unknown outcome", async () => {
    fetchSpy
      .mockResolvedValueOnce(respond(withId(fixture("get"), "m1")))
      .mockImplementation(async () => respond({ code: 500001, msg: "internal error" }, 500));
    const err = await run(["update", "m1", "--webhook", "https://example.com/new", "--rotate-secret"]).catch((e) => e);
    expect(err.message).toMatch(/webhook\.url/);
    expect(err.message).toContain("--webhook 'https://example.com/new'");
  });

  it("shell-quotes the webhook URL in the recovery hint", async () => {
    fetchSpy
      .mockResolvedValueOnce(respond(withId(fixture("get"), "m1")))
      .mockImplementation(async () => respond({ code: 500001, msg: "internal error" }, 500));
    const err = await run(["update", "m1", "--webhook", "https://example.com/h?a=1&b=it's", "--rotate-secret"]).catch((e) => e);
    expect(err.message).toContain(`--webhook 'https://example.com/h?a=1&b=it'\\''s'`);
  });

  it("does not treat the earlier lookup as proof that the webhook was newly added", async () => {
    const reply = withId(fixture("update_add_webhook"), "m1");
    delete reply.data.webhook.secret;
    fetchSpy.mockResolvedValueOnce(respond(withId(fixture("get"), "m1"))).mockResolvedValueOnce(respond(reply));
    const err = await run(["update", "m1", "--webhook", "https://example.com/h"]).catch((e) => e);
    expect(err.message).toMatch(/another client/i);
  });

  it("does not delete when the topic's domain filters changed while the prompt was open", async () => {
    setTTY(true);
    const before = withId(fixture("get"), "m1");
    before.data.topic.include_domains = ["a.example"];
    const after = withId(fixture("get"), "m1");
    after.data.topic.include_domains = ["b.example"];
    fetchSpy.mockResolvedValueOnce(respond(before)).mockResolvedValueOnce(respond(after));
    confirmMock.mockResolvedValue(true);
    const err = await run(["delete", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(OctenValidationError);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET", "GET"]);
  });

  it("does not report a delete whose reply lacks status deleted", async () => {
    for (const status of [undefined, "active"]) {
      const reply = withId(fixture("delete"), "m1");
      if (status === undefined) delete reply.data.status;
      else reply.data.status = status;
      fetchSpy.mockReset().mockImplementation(async () => respond(reply));
      const err = await run(["delete", "m1", "--yes"]).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toMatch(/status/);
    }
  });

  it("fails when the reply does not show the requested status", async () => {
    fetchSpy.mockImplementation(async () => respond(withId(fixture("update_pause"), "m1")));
    const err = await run(["resume", "m1"]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/status/);
  });

  it("rejects a list reply without its list instead of printing an empty one", async () => {
    for (const args of [["list"], ["runs", "m1"], ["events", "m1"]]) {
      fetchSpy.mockReset().mockImplementation(async () => respond({ code: 0, msg: "success", data: {} }));
      const err = await run([...args, "--pretty"]).catch((e) => e);
      expect(err, args.join(" ")).toBeInstanceOf(Error);
      expect(err.message).toMatch(/returned no data\.(monitors|runs|events)/);
    }
  });

  it("rejects a non-string webhook URL from --params before sending", async () => {
    fetchSpy.mockResolvedValueOnce(respond(withId(fixture("get"), "m1")));
    const err = await run(["update", "m1", "--params", '{"webhook":{"url":5}}']).catch((e) => e);
    expect(err).toBeInstanceOf(OctenValidationError);
    expect(calls(fetchSpy).filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

  it("accepts a URL change of an existing webhook without a secret in the reply", async () => {
    const before = withId(fixture("get"), "m1");
    before.data.webhook = { url: "https://example.com/old" };
    const reply = withId(fixture("update_add_webhook"), "m1");
    delete reply.data.webhook.secret;
    fetchSpy.mockResolvedValueOnce(respond(before)).mockResolvedValueOnce(respond(reply));
    await run(["update", "m1", "--webhook", "https://example.com/h", "--json"]);
    expect(calls(fetchSpy).map((c) => c.method)).toEqual(["GET", "PATCH"]);
  });
});
