import { describe, expect, it } from "vitest";
import { redactRemoteModelDiagnostic, sourceProviderFailureDetails } from "./diagnostics.js";

describe("shared request diagnostics", () => {
  it("preserves provider wording, reset times and multiline details", () => {
    const message = "You've hit your limit · resets 4am (America/Chicago).";
    const diagnostic = "rate_limit\nHTTP 429\nRequest ID: req_example";
    expect(sourceProviderFailureDetails(new Error(message), diagnostic)).toEqual({
      message,
      diagnostic,
    });
    expect(
      sourceProviderFailureDetails(
        new Error("OpenCode's free tier can only be used from within OpenCode"),
      )?.message,
    ).toBe("OpenCode's free tier can only be used from within OpenCode");
  });
  it("removes credential material and lender paths while retaining the error", () => {
    const value =
      'HTTP 401\nAuthorization: Bearer credential-123\n"api_key": "key-456"\nCookie: session=private; extra=cookie-secret\ntoken=secret\nhttps://user:password@example.com/v1?key=hidden#token\nC:\\Users\\Private\\config.json\n/home/private/config.json\n/srv/private/config.json\nsk-secretkey';
    const redacted = redactRemoteModelDiagnostic(value, 8192);
    expect(redacted).toContain("HTTP 401");
    expect(redacted).toContain("https://example.com/v1");
    for (const secret of [
      "credential-123",
      "key-456",
      "session=private",
      "cookie-secret",
      "/srv/private",
      "token=secret",
      "user:password",
      "hidden",
      "Private",
      "/home/private",
      "sk-secretkey",
    ])
      expect(redacted).not.toContain(secret);
  });
  it("bounds output and does not stringify arbitrary error objects", () => {
    expect(sourceProviderFailureDetails(new Error("x".repeat(9000)), "y".repeat(10000))).toEqual({
      message: "x".repeat(4096),
      diagnostic: "y".repeat(8192),
    });
    expect(sourceProviderFailureDetails({ apiKey: "secret" })).toBeUndefined();
  });
});
