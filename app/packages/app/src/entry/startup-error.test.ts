// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { formatStartupError } from "./startup-error";

describe("startup error formatting", () => {
  it("keeps a short JavaScript failure useful", () => {
    expect(
      formatStartupError(new TypeError("Cannot read properties of undefined (reading 'foo')")),
    ).toBe("TypeError: Cannot read properties of undefined (reading 'foo')");
  });

  it("redacts paths, URLs, email addresses, credentials and long tokens", () => {
    const error = new Error(
      "At /Users/robinson/private/file.ts https://example.com/a user@example.com token=abc123 abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN012345",
    );
    const formatted = formatStartupError(error);
    expect(formatted).toContain("[path]");
    expect(formatted).toContain("[URL]");
    expect(formatted).toContain("[email]");
    expect(formatted).toContain("[credential]");
    expect(formatted).toContain("[redacted]");
    expect(formatted).not.toContain("robinson");
  });

  it("uses only the first line and bounds output", () => {
    expect(formatStartupError(new Error("first line\nsecret second line"))).toBe(
      "Error: first line",
    );
    expect(
      formatStartupError({ name: "MySecretError", message: "x".repeat(300) }).length,
    ).toBeLessThanOrEqual(187);
  });
});
