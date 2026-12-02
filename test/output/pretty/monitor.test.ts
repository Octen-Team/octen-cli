import { describe, expect, it } from "vitest";
import { renderMonitor, renderMonitorList, renderRuns } from "../../../src/output/pretty/monitor.js";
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
