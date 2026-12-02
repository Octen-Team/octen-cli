import { describe, it, expect } from "vitest";
import {
  OctenAPIError,
  OctenBadRequestError,
  OctenConnectionError,
  OctenServerError,
  OctenTimeoutError,
} from "@octen.ai/sdk";
import { annotateMonitorError } from "../../../src/commands/monitor/errors.js";

function apiError(status: number, code: number, message = "server message") {
  const init = { status, code, requestId: "req_1", body: null, message };
  return status === 400 ? new OctenBadRequestError(init) : status >= 500 ? new OctenServerError(init) : new OctenAPIError(init);
}

describe("annotateMonitorError", () => {
  const hints: Array<[number, number, RegExp]> = [
    [409, 409103, /paused.*resume/i],
    [409, 409101, /still in progress/i],
    [429, 429101, /3 seconds/i],
    [404, 404101, /does not exist/i],
    [409, 409102, /get the monitor again.*before retrying/i],
    [400, 400101, /30 monitors/i],
  ];
  for (const [status, code, hint] of hints) {
    it(`adds the code and a hint for ${code}, keeping the same error object`, () => {
      const err = apiError(status, code);
      const out = annotateMonitorError(err, false);
      expect(out).toBe(err);
      expect(out).toBeInstanceOf(err.constructor);
      expect((out as Error).message).toContain("server message");
      expect((out as Error).message).toContain(`code ${code}`);
      expect((out as Error).message).toMatch(hint);
    });
  }

  it("adds only the code for an unlisted code", () => {
    const out = annotateMonitorError(apiError(400, 400199), false) as Error;
    expect(out.message).toContain("code 400199");
    expect(out.message).not.toMatch(/octen monitor list/);
  });

  it("warns that a write may have taken effect after a timeout, connection error or 5xx", () => {
    for (const err of [new OctenTimeoutError(), new OctenConnectionError(), apiError(500, 500001)]) {
      expect((annotateMonitorError(err, true) as Error).message).toMatch(/may already have taken effect.*octen monitor list/s);
    }
  });

  it("does not add that warning to a read", () => {
    expect((annotateMonitorError(new OctenTimeoutError(), false) as Error).message).not.toMatch(/octen monitor list/);
  });

  it("returns non-SDK errors unchanged", () => {
    const err = new Error("plain");
    expect(annotateMonitorError(err, true)).toBe(err);
    expect(err.message).toBe("plain");
  });
});

describe("annotateMonitorError, unreadable success", () => {
  it("warns on a write whose 2xx response could not be read, since the write did happen", () => {
    const err = new OctenAPIError({ status: 200, code: null, requestId: "req_1", body: "", message: "Invalid response body" });
    expect((annotateMonitorError(err, true) as Error).message).toMatch(/may already have taken effect/);
    const err2 = new OctenAPIError({ status: 200, code: null, requestId: "req_1", body: "", message: "Invalid response body" });
    expect((annotateMonitorError(err2, false) as Error).message).not.toMatch(/may already have taken effect/);
  });
});

describe("annotateMonitorError, 2xx with a business code", () => {
  it("does not warn when a 200 carries an error code, since the write was not applied", () => {
    const err = new OctenAPIError({ status: 200, code: 409103, requestId: "req_1", body: null, message: "Monitor is paused" });
    expect((annotateMonitorError(err, true) as Error).message).not.toMatch(/may already have taken effect/);
  });
  it("does not warn on a 4xx without a code", () => {
    const err = new OctenAPIError({ status: 404, code: null, requestId: null, body: null, message: "Not found" });
    expect((annotateMonitorError(err, true) as Error).message).not.toMatch(/may already have taken effect/);
  });
});

describe("annotateMonitorError, 408", () => {
  it("warns on a write that got HTTP 408, which the SDK reports as a plain API error", () => {
    const err = new OctenAPIError({ status: 408, code: null, requestId: null, body: null, message: "Request Timeout" });
    expect((annotateMonitorError(err, true) as Error).message).toMatch(/may already have taken effect/);
  });
});
