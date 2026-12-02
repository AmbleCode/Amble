import { describe, expect, test } from "vitest";
import { classifyProviderAccountFailure, classifyProviderFailure } from "./classification.js";

// Real/representative OpenCode error shapes (session.error payloads are stringified
// by toDiagnosticErrorMessage before they reach the manager gate).
const apiError = (data: Record<string, unknown>) =>
  JSON.stringify({ name: "APIError", data: { isRetryable: false, ...data } });

describe("OpenCode key-failure samples", () => {
  const cases: Array<[string, string, "usage" | "rate" | "authentication"]> = [
    [
      "expired key with status",
      apiError({
        message: "This API key has expired. Create a new API key in OpenCode Console",
        statusCode: 401,
        responseBody: '{"type":"error","error":{"type":"api_key_expired"}}',
      }),
      "authentication",
    ],
    [
      "expired key, message only",
      "This API key has expired. Create a new API key in OpenCode Console",
      "authentication",
    ],
    ["expired key, code only", "api_key_expired", "authentication"],
    ["revoked key, message only", "This API key has been revoked.", "authentication"],
    ["disabled key", "This API key is disabled", "authentication"],
    ["bad key text", "Invalid API key provided", "authentication"],
    [
      "zen credits",
      "Insufficient balance. Manage your billing here: https://opencode.ai/billing",
      "usage",
    ],
    ["go monthly limit", "Your subscription has reached its monthly usage limit.", "usage"],
    ["go rolling", "Rate limit exceeded. Please try again later.", "rate"],
    ["free limit", "Free usage exceeded, subscribe to Go or add credits", "usage"],
  ];
  for (const [name, text, kind] of cases) {
    test(name, () => {
      expect(classifyProviderAccountFailure(text)).toBe(kind);
    });
  }
  test("provider outage never switches", () => {
    expect(classifyProviderFailure("Service Unavailable 503")?.action).toBe("retry");
  });
});
