import { describe, expect, it } from "vitest";
import { redactClientErrorReport } from "./redact";

describe("redactClientErrorReport", () => {
  it("redacts token-shaped values and application links", () => {
    const report = [
      "token=secret123",
      "api_key: key-abc",
      "Open amble-foundation://pair?code=abcd",
    ].join("\n");

    const redacted = redactClientErrorReport(report);

    expect(redacted).not.toContain("secret123");
    expect(redacted).not.toContain("key-abc");
    expect(redacted).not.toContain("amble-foundation://pair");
    expect(redacted).toContain("[redacted]");
  });

  it("leaves ordinary error text intact", () => {
    expect(redactClientErrorReport("Message: boom")).toBe("Message: boom");
  });
});
