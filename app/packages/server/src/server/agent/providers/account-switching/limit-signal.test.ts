import { expect, test } from "vitest";
import {
  readClaudeRateLimitSignal,
  readCodexLimitSignal,
  readGoogleLimitSignal,
  readHttpLimitSignal,
  readOpenCodeLimitSignal,
  readOpenCodeSessionLimitSignal,
  readThrownLimitSignal,
} from "./limit-signal.js";

const NOW = new Date("2026-12-05T00:00:00.000Z").getTime();

test("Claude's rejected rate-limit event names the window and reset", () => {
  expect(
    readClaudeRateLimitSignal(
      { status: "rejected", rateLimitType: "seven_day", resetsAt: 1795917600 },
      NOW,
    ),
  ).toEqual({
    kind: "usage",
    source: "claude",
    window: "seven_day",
    resetsAt: 1795917600 * 1000,
  });
});

test("Claude's allowed warning is usage, not a failure", () => {
  expect(
    readClaudeRateLimitSignal({ status: "allowed_warning", rateLimitType: "five_hour" }, NOW),
  ).toBeNull();
  expect(readClaudeRateLimitSignal({ status: "allowed" }, NOW)).toBeNull();
});

test("Codex's usage_limit_reached carries its window and reset", () => {
  expect(
    readCodexLimitSignal(
      { type: "usage_limit_reached", window: "five_hour", resets_in_seconds: 3600 },
      NOW,
    ),
  ).toEqual({
    kind: "usage",
    source: "codex",
    window: "five_hour",
    resetsAt: NOW + 3_600_000,
  });
  expect(
    readCodexLimitSignal({ error: { code: "usage_limit_reached", resetsAt: 1795917600000 } }, NOW),
  ).toEqual({ kind: "usage", source: "codex", resetsAt: 1795917600000 });
});

test("an unrelated Codex error is not a limit", () => {
  expect(readCodexLimitSignal({ type: "server_error", message: "boom" }, NOW)).toBeNull();
});

test("OpenCode's structured HTTP error keeps its status and retry", () => {
  expect(
    readOpenCodeLimitSignal(
      {
        name: "APIError",
        data: { statusCode: 429, responseHeaders: { "retry-after": "30" } },
      },
      NOW,
    ),
  ).toEqual({ kind: "rate", source: "opencode", resetsAt: NOW + 30_000 });
});

test("OpenCode's exit diagnostic names a usage limit", () => {
  expect(
    readOpenCodeLimitSignal({ data: { message: "usage_limit_reached for this account" } }, NOW),
  ).toEqual({ kind: "usage", source: "opencode" });
});

test("Google's RESOURCE_EXHAUSTED with a QuotaFailure is a usage limit and keeps retryDelay", () => {
  expect(
    readGoogleLimitSignal(
      {
        code: 8,
        status: "RESOURCE_EXHAUSTED",
        details: [
          { "@type": "type.googleapis.com/google.rpc.QuotaFailure", reason: "QUOTA_EXHAUSTED" },
          { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "58s" },
        ],
      },
      NOW,
    ),
  ).toEqual({ kind: "usage", source: "google", resetsAt: NOW + 58_000 });
});

test("Google's plain throttling stays a rate limit", () => {
  expect(
    readGoogleLimitSignal({ code: 8, status: "RESOURCE_EXHAUSTED", message: "slow down" }, NOW),
  ).toEqual({ kind: "rate", source: "google" });
});

test("direct-key HTTP status and headers name the limit", () => {
  expect(readHttpLimitSignal({ status: 402 }, NOW)).toEqual({ kind: "billing", source: "http" });
  expect(readHttpLimitSignal({ status: 429, headers: { "Retry-After": "90" } }, NOW)).toEqual({
    kind: "rate",
    source: "http",
    resetsAt: NOW + 90_000,
  });
});

test("a thrown error's limit is read through its cause chain", () => {
  const signal = { kind: "usage" as const, source: "codex" as const };
  expect(readThrownLimitSignal({ limit: signal })).toEqual(signal);
  expect(readThrownLimitSignal({ cause: { cause: { limit: signal } } })).toEqual(signal);
  expect(readThrownLimitSignal(new Error("plain"))).toBeNull();
});

const goLimit = (limitName: string) => ({
  type: "provider.go-limit",
  message: `OpenCode Go ${limitName} usage limit reached.`,
  status: 429,
  retryAfterMs: 120_000,
  response: {
    body: JSON.stringify({ error: { type: "GoUsageLimitError" }, metadata: { limitName } }),
  },
});

test("OpenCode 2's Go refusal is a usage limit that names its window and reset", () => {
  for (const [name, window] of [
    ["5 hour", "five_hour"],
    ["weekly", "weekly"],
    ["monthly", "monthly"],
  ])
    expect(readOpenCodeSessionLimitSignal(goLimit(name), NOW)).toEqual({
      kind: "usage",
      source: "opencode",
      window,
      resetsAt: NOW + 120_000,
    });
});

test("OpenCode 2's other limit errors keep their kind", () => {
  const read = (error: Record<string, unknown>) =>
    readOpenCodeSessionLimitSignal({ message: "refused", ...error }, NOW);
  expect(read({ type: "provider.free-limit", status: 429 })).toEqual({
    kind: "usage",
    source: "opencode",
  });
  expect(read({ type: "provider.budget-limit", status: 429 })).toMatchObject({ kind: "usage" });
  expect(read({ type: "provider.rate-limit", retryAfterMs: 45_000 })).toEqual({
    kind: "rate",
    source: "opencode",
    resetsAt: NOW + 45_000,
  });
  expect(read({ type: "provider.quota", status: 402 })).toMatchObject({ kind: "billing" });
});

test("an OpenCode 2 error that is not a limit gives no signal", () => {
  expect(
    readOpenCodeSessionLimitSignal({ type: "provider.auth", message: "no", status: 401 }, NOW),
  ).toBeNull();
  expect(readOpenCodeSessionLimitSignal({ type: "provider", message: "boom" }, NOW)).toBeNull();
  expect(readOpenCodeSessionLimitSignal(undefined, NOW)).toBeNull();
});
