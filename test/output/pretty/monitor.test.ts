import { describe, expect, it } from "vitest";
import { renderMonitor, renderMonitorList } from "../../../src/output/pretty/monitor.js";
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
