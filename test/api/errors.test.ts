import { describe, it, expect } from "vitest";
import { OctenAuthError, OctenValidationError, OctenAPIError, exitCodeFor } from "../../src/api/errors.js";

describe("errors", () => {
  it("maps error classes to exit codes", () => {
    expect(exitCodeFor(new OctenAuthError("no key"))).toBe(2);
    expect(exitCodeFor(new OctenValidationError("bad"))).toBe(2);
    expect(exitCodeFor(new OctenAPIError("boom", 500))).toBe(1);
    expect(exitCodeFor(new Error("other"))).toBe(1);
  });
});

describe("exitCodeFor with SDK errors", () => {
  it("maps the SDK's validation and authentication errors to 2", async () => {
    const sdk = await import("@octen.ai/sdk");
    expect(exitCodeFor(new sdk.OctenValidationError("limit", "limit must be 1-100"))).toBe(2);
    const init = { status: 401, code: 401001, requestId: null, body: null, message: "bad key" };
    expect(exitCodeFor(new sdk.OctenAuthenticationError(init))).toBe(2);
  });

  it("maps other SDK errors to 1", async () => {
    const sdk = await import("@octen.ai/sdk");
    const init = { status: 500, code: 500001, requestId: null, body: null, message: "boom" };
    expect(exitCodeFor(new sdk.OctenServerError(init))).toBe(1);
    expect(exitCodeFor(new sdk.OctenTimeoutError())).toBe(1);
  });

  it("maps a cancelled confirmation to 1", async () => {
    const { OctenCancelledError } = await import("../../src/api/errors.js");
    expect(exitCodeFor(new OctenCancelledError())).toBe(1);
  });
});
