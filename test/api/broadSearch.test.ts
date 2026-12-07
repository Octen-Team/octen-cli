import { describe, it, expect } from "vitest";
import { buildBroadSearchRequest } from "../../src/api/search.js";
import { OctenValidationError } from "../../src/api/errors.js";

describe("buildBroadSearchRequest", () => {
  it("nests per-query options under search_options and keeps query/max_queries at top level", () => {
    expect(buildBroadSearchRequest("hi", { maxQueries: 3, count: 10, safesearch: "off" })).toEqual({
      query: "hi",
      max_queries: 3,
      search_options: { count: 10, safesearch: "off" },
    });
  });
  it("omits search_options when no per-query options are given", () => {
    expect(buildBroadSearchRequest("hi", { maxQueries: 2 })).toEqual({
      query: "hi",
      max_queries: 2,
    });
  });
  it("omits max_queries when not provided (server default applies)", () => {
    expect(buildBroadSearchRequest("hi", { count: 5 })).toEqual({
      query: "hi",
      search_options: { count: 5 },
    });
  });
  it("rejects max-queries out of range", () => {
    expect(() => buildBroadSearchRequest("hi", { maxQueries: 0 })).toThrow(OctenValidationError);
    expect(() => buildBroadSearchRequest("hi", { maxQueries: 31 })).toThrow(OctenValidationError);
  });
  it("requires a query", () => {
    expect(() => buildBroadSearchRequest("", { maxQueries: 3 })).toThrow(OctenValidationError);
  });
  it("validates inner search options too (count range, enums)", () => {
    expect(() => buildBroadSearchRequest("hi", { count: 101 })).toThrow(OctenValidationError);
    expect(() => buildBroadSearchRequest("hi", { safesearch: "bogus" as never })).toThrow(OctenValidationError);
  });
  it("maps highlight/full_content into nested objects inside search_options", () => {
    expect(buildBroadSearchRequest("hi", { highlight: true, highlightMaxTokens: 300 })).toMatchObject({
      search_options: { highlight: { enable: true, max_tokens: 300 } },
    });
  });
  it("nests language inside search_options, not at the top level", () => {
    expect(buildBroadSearchRequest("hi", { language: ["en"] })).toEqual({
      query: "hi",
      search_options: { language: ["en"] },
    });
  });
  it("omits language when not provided (server default = no filter)", () => {
    const req = buildBroadSearchRequest("hi", { count: 5 });
    expect(req).not.toHaveProperty("language");
    expect(req.search_options).not.toHaveProperty("language");
  });

  it("nests result_type under search_options, never at the top level", () => {
    const req = buildBroadSearchRequest("hi", { resultType: "dynamic" });
    expect(req).toEqual({ query: "hi", search_options: { result_type: "dynamic" } });
    expect(req).not.toHaveProperty("result_type");
  });
  it("omits result_type, and search_options with it, when unset", () => {
    expect(buildBroadSearchRequest("hi", {})).toEqual({ query: "hi" });
    expect(buildBroadSearchRequest("hi", { count: 3 })).toEqual({ query: "hi", search_options: { count: 3 } });
  });
  it("rejects a result-type outside standard|dynamic, with no normalisation", () => {
    for (const bad of ["fast", "Dynamic", "", " "]) {
      expect(() => buildBroadSearchRequest("hi", { resultType: bad as never })).toThrow(
        "--result-type must be one of: standard, dynamic",
      );
    }
  });
});
