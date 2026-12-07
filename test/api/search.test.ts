import { describe, it, expect } from "vitest";
import { buildSearchRequest } from "../../src/api/search.js";
import { OctenValidationError } from "../../src/api/errors.js";

describe("buildSearchRequest", () => {
  it("includes only provided fields", () => {
    expect(buildSearchRequest("hi", { count: 5, safesearch: "off" }))
      .toEqual({ query: "hi", count: 5, safesearch: "off" });
  });
  it("rejects count out of range", () => {
    expect(() => buildSearchRequest("hi", { count: 0 })).toThrow(OctenValidationError);
    expect(() => buildSearchRequest("hi", { count: 101 })).toThrow(OctenValidationError);
  });
  it("rejects >5 include-text", () => {
    expect(() => buildSearchRequest("hi", { includeText: ["a","b","c","d","e","f"] })).toThrow(OctenValidationError);
  });
  it("maps highlight flags into a nested object", () => {
    expect(buildSearchRequest("hi", { highlight: true, highlightMaxTokens: 300 }))
      .toMatchObject({ highlight: { enable: true, max_tokens: 300 } });
  });
  it("rejects an invalid time-range with a helpful message", () => {
    expect(() => buildSearchRequest("hi", { timeRange: "1d" })).toThrow(OctenValidationError);
    expect(() => buildSearchRequest("hi", { timeRange: "1d" })).toThrow(/time-range/);
  });
  it("accepts valid time-range values", () => {
    expect(buildSearchRequest("hi", { timeRange: "day" })).toMatchObject({ time_range: "day" });
    expect(buildSearchRequest("hi", { timeRange: "d" })).toMatchObject({ time_range: "d" });
    expect(buildSearchRequest("hi", { timeRange: "week" })).toMatchObject({ time_range: "week" });
  });
  it("never sends topic — the API reference does not document it", () => {
    expect(buildSearchRequest("hi", { topic: "news" } as never)).not.toHaveProperty("topic");
  });
  it("rejects an invalid safesearch", () => {
    expect(() => buildSearchRequest("hi", { safesearch: "x" as never })).toThrow(OctenValidationError);
  });
  it("rejects an invalid format", () => {
    expect(() => buildSearchRequest("hi", { format: "x" as never })).toThrow(OctenValidationError);
  });
  it("rejects highlight-max-tokens outside 100-20000", () => {
    // API: "must be at least 100" / "must be at most 20000"
    expect(() => buildSearchRequest("hi", { highlight: true, highlightMaxTokens: 50 })).toThrow(
      OctenValidationError,
    );
    expect(() => buildSearchRequest("hi", { highlight: true, highlightMaxTokens: 20_001 })).toThrow(
      OctenValidationError,
    );
    expect(
      buildSearchRequest("hi", { highlight: true, highlightMaxTokens: 20_000 }),
    ).toMatchObject({ highlight: { enable: true, max_tokens: 20_000 } });
  });
  it("never sends include_videos — documented on /extract only", () => {
    // The API accepts and honours it, but the search reference does not list
    // it; extract does, and keeps its --videos flag.
    const req = buildSearchRequest("hi", { images: true } as never);
    expect(req).not.toHaveProperty("include_videos");
    expect(req).toHaveProperty("include_images", true);
  });
  it("rejects full-content-max-tokens outside 100-100000", () => {
    expect(() =>
      buildSearchRequest("hi", { fullContent: true, fullContentMaxTokens: 99 }),
    ).toThrow(OctenValidationError);
    expect(() =>
      buildSearchRequest("hi", { fullContent: true, fullContentMaxTokens: 100_001 }),
    ).toThrow(OctenValidationError);
    expect(
      buildSearchRequest("hi", { fullContent: true, fullContentMaxTokens: 100_000 }),
    ).toMatchObject({ full_content: { enable: true, max_tokens: 100_000 } });
  });
  it("expands a bare start/end date to start/end of day", () => {
    expect(buildSearchRequest("hi", { startTime: "2024-01-01", endTime: "2024-12-31" })).toMatchObject({
      start_time: "2024-01-01T00:00:00Z",
      end_time: "2024-12-31T23:59:59Z",
    });
  });
  it("passes a full ISO datetime through unchanged", () => {
    expect(buildSearchRequest("hi", { startTime: "2024-01-01T08:30:00Z" })).toMatchObject({
      start_time: "2024-01-01T08:30:00Z",
    });
  });
  it("rejects an unparseable time bound", () => {
    expect(() => buildSearchRequest("hi", { startTime: "last tuesday" })).toThrow(OctenValidationError);
  });
  it("includes language as a top-level array field when provided", () => {
    expect(buildSearchRequest("hi", { language: ["en", "zh"] }))
      .toEqual({ query: "hi", language: ["en", "zh"] });
  });
  it("omits language when not provided (server default = no filter)", () => {
    expect(buildSearchRequest("hi", { count: 5 })).not.toHaveProperty("language");
  });

  it("sends result_type at the top level when set, and omits it otherwise", () => {
    expect(buildSearchRequest("hi", { resultType: "dynamic" })).toEqual({ query: "hi", result_type: "dynamic" });
    expect(buildSearchRequest("hi", { resultType: "standard" })).toEqual({ query: "hi", result_type: "standard" });
    expect(buildSearchRequest("hi", { count: 5 })).not.toHaveProperty("result_type");
  });
  it("rejects a result-type outside standard|dynamic, with no normalisation", () => {
    for (const bad of ["fast", "Dynamic", "", " ", " dynamic"]) {
      expect(() => buildSearchRequest("hi", { resultType: bad as never })).toThrow(
        "--result-type must be one of: standard, dynamic",
      );
    }
  });
});
