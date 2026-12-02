import { describe, expect, it } from "vitest";
import { renderEvents, renderMonitor, renderMonitorList, renderRun, renderRuns } from "../../../src/output/pretty/monitor.js";
import { fixture } from "../../commands/monitor/helpers.js";

describe("renderMonitor", () => {
  it("shows the name, id, what it watches and the schedule", () => {
    const res = fixture("get");
    const text = renderMonitor(res);
    expect(text).toContain(res.data.name);
    expect(text).toContain(res.data.monitor_id);
    expect(text).toContain(res.data.topic.query);
    expect(text).toContain(res.data.schedule.interval);
  });

  it("shows a cron schedule with its time zone", () => {
    const res = fixture("get");
    res.data.schedule = { cron: "0 9 * * *", timezone: "Asia/Shanghai" };
    expect(renderMonitor(res)).toMatch(/0 9 \* \* \*.*Asia\/Shanghai/);
  });

  it("does not print the secret notice without a secret", () => {
    expect(renderMonitor(fixture("get"))).not.toMatch(/only shown once/i);
  });
});

describe("renderMonitorList", () => {
  it("says so when there are no monitors", () => {
    expect(renderMonitorList({ code: 0, data: { monitors: [], next_cursor: "" } })).toMatch(/no monitors/i);
  });
});

describe("escaping", () => {
  it("escapes control characters in the type and the run counters", () => {
    const list = { code: 0, data: { monitors: [{ monitor_id: "m1", name: "n", type: "topic\u001b[2J", status: "active" }], next_cursor: "" } };
    expect(renderMonitorList(list)).not.toContain("\u001b[2J");
    const runs = { code: 0, data: { runs: [{ run_id: "r1", status: "completed", items_total: "1\u001b[2J" }], next_cursor: "" } };
    expect(renderRuns(runs)).not.toContain("\u001b[2J");
  });
});

describe("page-numbered lists", () => {
  it("show the total, also on an empty page", () => {
    const one = { code: 0, data: { monitors: [{ monitor_id: "m1", name: "n", type: "topic", status: "active" }], next_cursor: "", total: 42 } };
    expect(renderMonitorList(one)).toMatch(/42/);
    expect(renderMonitorList({ code: 0, data: { monitors: [], next_cursor: "", total: 42 } })).toMatch(/42/);
  });
});

describe("run counts and field changes", () => {
  it("calls items_notified events, not notifications (API: events generated)", () => {
    const runs = { code: 0, data: { runs: [{ run_id: "r1", status: "completed", items_total: 3, items_changed: 2, items_notified: 1 }], next_cursor: "" } };
    const text = renderRuns(runs);
    expect(text).toMatch(/1 event/);
    expect(text).not.toMatch(/notified/);
  });
  it("lists only fields whose changed flag is true", () => {
    const events = { code: 0, data: { events: [{ change_status: "changed", title: "T", changed: {
      price: { previous: 120, current: 99, changed: true },
      blurb: { previous: "a", current: "b", changed: false },
    } }], next_cursor: "" } };
    const text = renderEvents(events);
    expect(text).toMatch(/price.*120.*99/);
    expect(text).not.toMatch(/blurb/);
  });
  it("shows the extracted fields when an event has no field changes (API: fields)", () => {
    const events = { code: 0, data: { events: [{ change_status: "new", title: "T", fields: { price: 849 } }], next_cursor: "" } };
    expect(renderEvents(events)).toMatch(/price.*849/);
    const run = { code: 0, data: { run_id: "r1", status: "completed", items: [{ change_status: "new", url: "https://e.example", fields: { price: 849 } }] } };
    expect(renderRun(run)).toMatch(/price.*849/);
  });
  it("still lists a field whose changed flag is missing", () => {
    const events = { code: 0, data: { events: [{ change_status: "changed", title: "T", changed: { price: { previous: 120, current: 99 } } }], next_cursor: "" } };
    expect(renderEvents(events)).toMatch(/price.*120.*99/);
  });
});

describe("skipped and failed runs", () => {
  it("show why", () => {
    const runs = { code: 0, data: { runs: [
      { run_id: "r1", status: "skipped", skip_reason: "no_change_window" },
      { run_id: "r2", status: "failed", error_code: "fetch_failed" },
    ], next_cursor: "" } };
    const text = renderRuns(runs);
    expect(text).toContain("no_change_window");
    expect(text).toContain("fetch_failed");
  });
});
