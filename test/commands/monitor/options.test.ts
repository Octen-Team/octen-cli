import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OctenValidationError } from "../../../src/api/errors.js";
import {
  buildCreateParams,
  buildEventsParams,
  buildListParams,
  buildRunsParams,
  buildUpdateParams,
  needsTypeLookup,
  parseChoiceOpt,
  parseField,
  parseMetadata,
  readParams,
} from "../../../src/commands/monitor/options.js";

// Field names, types and query parameters follow testdata/openapi.json of octen-js (2026-11-30).
describe("parseField", () => {
  it("splits on the first two colons only, so the description may contain colons", () => {
    expect(parseField("price:number:Price in USD: incl. tax")).toEqual([
      { field_name: "price", field_type: "number", field_desc: "Price in USD: incl. tax" },
    ]);
  });
  it("allows the description to be left out and appends to earlier fields", () => {
    expect(parseField("title:string", [{ field_name: "a", field_type: "boolean" }])).toEqual([
      { field_name: "a", field_type: "boolean" },
      { field_name: "title", field_type: "string" },
    ]);
  });
  it("rejects an unknown type or a missing type", () => {
    expect(() => parseField("x:date")).toThrow(OctenValidationError);
    expect(() => parseField("x")).toThrow(OctenValidationError);
  });
});

describe("parseMetadata", () => {
  it("splits on the first = and appends", () => {
    expect(parseMetadata("team=a=b", { env: "prod" })).toEqual({ env: "prod", team: "a=b" });
  });
  it("rejects a pair without = or with an empty key", () => {
    expect(() => parseMetadata("team")).toThrow(OctenValidationError);
    expect(() => parseMetadata("=x")).toThrow(OctenValidationError);
  });
});

describe("parseChoiceOpt", () => {
  it("accepts a listed value and rejects others", () => {
    const p = parseChoiceOpt("--status", ["active", "paused"]);
    expect(p("paused")).toBe("paused");
    expect(() => p("stopped")).toThrow(OctenValidationError);
  });
});

describe("readParams", () => {
  it("reads inline JSON and @file JSON", () => {
    expect(readParams('{"topic":{"include_images":true}}')).toEqual({ topic: { include_images: true } });
    const dir = mkdtempSync(join(tmpdir(), "octen-params-"));
    writeFileSync(join(dir, "p.json"), '{"name":"n"}');
    expect(readParams(`@${join(dir, "p.json")}`)).toEqual({ name: "n" });
  });
  it("rejects invalid JSON and non-objects", () => {
    expect(() => readParams("{bad")).toThrow(OctenValidationError);
    expect(() => readParams("[1]")).toThrow(OctenValidationError);
  });
});

describe("buildCreateParams", () => {
  it("builds a topic monitor", () => {
    expect(buildCreateParams({ topic: "q", interval: "30d" })).toEqual({
      type: "topic",
      topic: { query: "q" },
      schedule: { interval: "30d" },
    });
  });
  it("builds a page monitor with fields", () => {
    const field = [{ field_name: "price", field_type: "number" as const }];
    expect(buildCreateParams({ page: ["https://a.example"], field })).toEqual({
      type: "page",
      page: { urls: ["https://a.example"], output_schema: field },
    });
  });
  it("puts fields and domains under topic for a topic monitor", () => {
    const field = [{ field_name: "t", field_type: "string" as const }];
    expect(buildCreateParams({ topic: "q", field, includeDomains: ["a.com"], excludeDomains: ["b.com"] })).toEqual({
      type: "topic",
      topic: { query: "q", output_schema: field, include_domains: ["a.com"], exclude_domains: ["b.com"] },
    });
  });
  it("maps the remaining options", () => {
    expect(
      buildCreateParams({
        topic: "q",
        name: "n",
        condition: "c",
        cron: "0 9 * * *",
        timezone: "Asia/Shanghai",
        webhook: "https://h.example/x",
        email: ["a@example.com"],
        metadata: { k: "v" },
      }),
    ).toEqual({
      type: "topic",
      topic: { query: "q" },
      name: "n",
      condition: "c",
      schedule: { cron: "0 9 * * *", timezone: "Asia/Shanghai" },
      webhook: { url: "https://h.example/x" },
      email: { to: ["a@example.com"] },
      metadata: { k: "v" },
    });
  });
  it("needs exactly one of --topic and --page", () => {
    expect(() => buildCreateParams({})).toThrow(OctenValidationError);
    expect(() => buildCreateParams({ topic: "q", page: ["https://a.example"] })).toThrow(OctenValidationError);
  });
  it("rejects domain filters on a page monitor", () => {
    expect(() => buildCreateParams({ page: ["https://a.example"], includeDomains: ["a.com"] })).toThrow(OctenValidationError);
  });
  it("rejects --timezone without --cron", () => {
    expect(() => buildCreateParams({ topic: "q", interval: "1d", timezone: "UTC" })).toThrow(OctenValidationError);
  });
  it("deep-merges --params and rejects a field set twice", () => {
    expect(buildCreateParams({ topic: "q", params: { topic: { highlight: { enable: true } } } })).toEqual({
      type: "topic",
      topic: { query: "q", highlight: { enable: true } },
    });
    expect(() => buildCreateParams({ topic: "q", params: { topic: { query: "x" } } })).toThrow(OctenValidationError);
  });
});

describe("needsTypeLookup", () => {
  it("is true only for options that depend on the monitor type", () => {
    for (const o of [{ field: [] }, { includeDomains: ["a"] }, { excludeDomains: ["a"] }, { topic: "q" }, { page: ["u"] }]) {
      expect(needsTypeLookup(o)).toBe(true);
    }
    expect(needsTypeLookup({ name: "n", status: "paused", clear: ["webhook"] })).toBe(false);
  });
});

describe("buildUpdateParams", () => {
  it("rejects an empty update", () => {
    expect(() => buildUpdateParams({}, undefined)).toThrow(OctenValidationError);
  });
  it("sends only what was given, without type", () => {
    expect(buildUpdateParams({ status: "paused" }, undefined)).toEqual({ status: "paused" });
    expect(buildUpdateParams({ topic: "q" }, "topic")).toEqual({ topic: { query: "q" } });
    expect(buildUpdateParams({ page: ["https://a.example"] }, "page")).toEqual({ page: { urls: ["https://a.example"] } });
  });
  it("clears the allowed fields with null and rejects others", () => {
    expect(buildUpdateParams({ clear: ["webhook", "metadata"] }, undefined)).toEqual({ webhook: null, metadata: null });
    expect(() => buildUpdateParams({ clear: ["name"] }, undefined)).toThrow(OctenValidationError);
    expect(() => buildUpdateParams({ clear: ["webhook"], webhook: "https://h.example" }, undefined)).toThrow(OctenValidationError);
  });
  it("rotates the secret, with or without a new URL", () => {
    expect(buildUpdateParams({ rotateSecret: true }, undefined)).toEqual({ webhook: { rotate_secret: true } });
    expect(buildUpdateParams({ rotateSecret: true, webhook: "https://h.example" }, undefined)).toEqual({
      webhook: { url: "https://h.example", rotate_secret: true },
    });
  });
  it("puts fields under the monitor's type and rejects options of the other type", () => {
    const field = [{ field_name: "p", field_type: "number" as const }];
    expect(buildUpdateParams({ field }, "page")).toEqual({ page: { output_schema: field } });
    expect(buildUpdateParams({ field }, "topic")).toEqual({ topic: { output_schema: field } });
    expect(() => buildUpdateParams({ includeDomains: ["a.com"] }, "page")).toThrow(OctenValidationError);
    expect(() => buildUpdateParams({ topic: "q" }, "page")).toThrow(OctenValidationError);
    expect(() => buildUpdateParams({ page: ["https://a.example"] }, "topic")).toThrow(OctenValidationError);
  });
});

describe("query builders", () => {
  it("maps list, runs and events options and leaves out unset ones", () => {
    expect(buildListParams({ status: "paused", limit: 5 })).toEqual({ status: "paused", limit: 5 });
    expect(buildListParams({ name: "x", pageNo: 2 })).toEqual({ name: "x", page_no: 2 });
    expect(buildRunsParams({ status: "completed", onlyChanged: true, onlyNotified: true, orderBy: "time_asc", cursor: "c" })).toEqual({
      status: "completed",
      only_changed: true,
      only_notified: true,
      order_by: "time_asc",
      cursor: "c",
    });
    expect(buildEventsParams({ run: "r1", orderBy: "time_asc", limit: 5 })).toEqual({ run_id: "r1", order_by: "time_asc", limit: 5 });
  });
});

describe("review fixes", () => {
  it("accepts --timezone when the cron comes from --params", () => {
    expect(buildCreateParams({ topic: "q", timezone: "UTC", params: { schedule: { cron: "0 9 * * *" } } })).toEqual({
      type: "topic",
      topic: { query: "q" },
      schedule: { timezone: "UTC", cron: "0 9 * * *" },
    });
    expect(() => buildCreateParams({ topic: "q", timezone: "UTC" })).toThrow(OctenValidationError);
  });

  it("treats inherited property names as ordinary keys when merging --params", () => {
    expect(buildCreateParams({ topic: "q", metadata: { team: "ops" }, params: { metadata: { constructor: "x" } } }).metadata).toEqual({
      team: "ops",
      constructor: "x",
    });
  });
});
