import { expect, test } from "vitest";
import { classifyProviderAccountFailure, classifyProviderFailure } from "./index.js";

const ACCOUNT_SWITCH_CASES = [
  // Existing behavior: these must keep their exact result.
  ["usage_limit_reached", "usage"],
  ["You've hit your limit · resets at 6pm", "usage"],
  ["You've hit your session limit · resets 2:40pm (America/Chicago)", "usage"],
  ["You've hit your weekly limit · resets Mon", "usage"],
  ["You have exhausted your daily quota", "usage"],
  ["Your credit balance is too low", "usage"],
  ["RESOURCE_EXHAUSTED: too many requests", "rate"],
  ["429 rate limit", "rate"],
  ["401 unauthorized", "authentication"],
  ["Authentication required.", "authentication"],
  ["network unavailable", null],
  ["project access denied", null],

  // Claude / Anthropic.
  ["Claude AI usage limit reached|1730000000", "usage"],
  ["5-hour limit reached ∙ resets 3pm", "usage"],
  ["You’ve hit your limit · resets 6pm", "usage"],
  ["You’ve hit your session limit · resets 2:40pm", "usage"],
  ["You're out of extra usage · resets 4pm", "usage"],
  ["Number of requests has exceeded your rate limit", "rate"],
  ["invalid x-api-key", "authentication"],
  ["OAuth token has expired", "authentication"],
  ["Please run /login", "authentication"],

  // OpenAI / Codex.
  ["insufficient_quota: you exceeded your current quota", "usage"],
  ["You exceeded your current quota, please check your plan and billing details.", "usage"],
  ["billing_hard_limit_reached", "usage"],
  ["Incorrect API key provided: sk-live-example", "authentication"],
  ["Missing bearer or basic authentication in header", "authentication"],
  ["The model is overloaded. Please try again later.", null],
  ["503 Service Unavailable", null],
  ["529 overloaded_error", null],

  // Google Gemini.
  ["Quota exceeded for quota metric 'Generate Content API requests per minute'", "usage"],
  ["API key not valid. Please pass a valid API key.", "authentication"],
  ["PERMISSION_DENIED: The caller does not have permission", "authentication"],
  ["User location is not supported for the API use.", null],

  // DeepSeek, OpenRouter, xAI and other Pi key sources.
  ["Insufficient Balance", "usage"],
  ['{"error":{"message":"Insufficient credits","code":402}}', "usage"],
  ["Key limit exceeded", "usage"],
  [
    "Your team has either used all available credits or reached its monthly spending limit",
    "usage",
  ],
  ["You have exceeded your monthly included credits", "usage"],
  ["exceeded_current_quota_error", "usage"],
  ["1113 insufficient balance", "usage"],
  ["No auth credentials found", "authentication"],
  ["invalid_grant", "authentication"],
  ["tokens per day (TPD) limit reached", "rate"],
  ["Retry-After: 60", "rate"],
  ["ThrottlingException", "rate"],

  // Copilot / OpenCode / sanitized native text.
  ["You've reached your monthly limit", "usage"],
  ["premium request quota exceeded", "usage"],
  ["You have exceeded your rate limit. Please try again later.", "rate"],
  ["quota exceeded (429)", "usage"],
  ["rate limit reached (429)", "rate"],
  ["authentication failed (401)", "authentication"],
  ["Bad credentials", "authentication"],
  ["Your account has been suspended", "authentication"],
  ["organization has been disabled", "authentication"],

  // Not account scoped.
  ["Country, region, or territory not supported", null],
  ["model_not_found", null],
  ["The model `gpt-9` does not exist", null],
  ["context_length_exceeded", null],
  ["content_policy_violation", null],
  ["Permission denied: /Users/example/private.txt", null],
  ["invalid tool argument", null],
  ["connect ECONNREFUSED 127.0.0.1:443", null],
  ["timeout after 30000ms", null],
  ["aborted", null],
] as const;

test.each(ACCOUNT_SWITCH_CASES)(
  "classifies %s without fabricating an account failure",
  (message, expected) => {
    expect(classifyProviderAccountFailure(message)).toBe(expected);
  },
);

test("classifies provider failures by truthfulness of the remedy", () => {
  expect(classifyProviderFailure("Insufficient credits")).toMatchObject({
    kind: "billing",
    action: "switch",
    resetAt: null,
  });
  expect(classifyProviderAccountFailure("Insufficient credits")).toBe("usage");
  expect(classifyProviderFailure("You've hit your limit · resets in 30m")).toMatchObject({
    kind: "usage",
    action: "switch",
  });
  expect(classifyProviderFailure("The model is overloaded")).toMatchObject({
    kind: "overloaded",
    action: "retry",
  });
  expect(classifyProviderAccountFailure("The model is overloaded")).toBeNull();
  expect(classifyProviderFailure("Country, region, or territory not supported")).toMatchObject({
    kind: "region",
    action: "user-action",
  });
  expect(classifyProviderFailure("project access denied")).toBeNull();
});

test("reset hints are parsed from the same provider text that was classified", () => {
  const now = Date.UTC(2026, 9, 26, 10, 0, 0);
  const usage = classifyProviderFailure("usage_limit_reached resets in 2h", now);
  expect(usage?.resetAt).toBe(now + 2 * 60 * 60 * 1000);
  expect(
    classifyProviderFailure("You've hit your session limit · resets 2:40pm (America/Chicago)", now)
      ?.resetAt,
  ).toBe(Date.UTC(2026, 9, 26, 19, 40, 0));
  expect(classifyProviderFailure("429 rate limit", now)?.resetAt).toBeNull();
});

test("classification never returns raw provider text", () => {
  const secret = "sk-live-fixture-secret";
  const result = classifyProviderFailure(`401 unauthorized: Incorrect API key provided: ${secret}`);
  expect(result).not.toBeNull();
  expect(JSON.stringify(result)).not.toContain(secret);
});

test("a structured signal wins over the failure text, and the text remains the fallback", () => {
  const now = Date.UTC(2026, 11, 5, 0, 0, 0);
  expect(
    classifyProviderFailure("the provider said something new", now, {
      kind: "usage",
      source: "claude",
      window: "five_hour",
      resetsAt: now + 3_600_000,
    }),
  ).toEqual({ kind: "usage", action: "switch", resetAt: now + 3_600_000 });
  expect(
    classifyProviderAccountFailure("the provider said something new", {
      kind: "rate",
      source: "google",
    }),
  ).toBe("rate");
  expect(
    classifyProviderAccountFailure("the provider said something new", {
      kind: "billing",
      source: "http",
    }),
  ).toBe("usage");
  expect(classifyProviderAccountFailure("429 rate limit")).toBe("rate");
  expect(classifyProviderFailure("the provider said something new")).toBeNull();
});
