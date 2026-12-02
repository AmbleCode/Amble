import { expect, it, vi } from "vitest";
import { NativeReviewClaims, inspectNativeReviewRuntime } from "./index.js";
import { NativeReviewTargetSchema } from "@getpaseo/protocol/native-review";

it("recognizes only the exact pre-dispatch schema rejection, once per runtime", async () => {
  const schemaError = {
    code: -32600,
    message: "Invalid request: invalid type: null, expected a string",
  };
  const request = vi.fn().mockRejectedValue(schemaError);
  const client = { request };
  const a = inspectNativeReviewRuntime(client),
    b = inspectNativeReviewRuntime(client);
  expect(a).toBe(b);
  expect(await a.supported).toBe("supported");
  expect(request).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith(
    "review/start",
    { threadId: null, target: { type: "uncommittedChanges" } },
    2000,
  );
  expect(inspectNativeReviewRuntime({ request }).key).not.toBe(a.key);
});
it.each([
  [{ code: -32601, message: "Method not found" }, "unsupported"],
  [{ code: -32600, message: "Invalid request: unknown variant review/start" }, "unknown"],
  [{ code: -32602, message: "Invalid params" }, "unknown"],
  [new Error("timeout /private/credential"), "unknown"],
])("does not infer capability from another error %j", async (error, result) => {
  const client = { request: vi.fn().mockRejectedValue(error) };
  expect(await inspectNativeReviewRuntime(client).supported).toBe(result);
  expect(await inspectNativeReviewRuntime(client).supported).toBe(result);
  expect(client.request).toHaveBeenCalledOnce();
});
it("treats an unexpected successful probe as unknown", async () => {
  expect(await inspectNativeReviewRuntime({ request: async () => ({}) }).supported).toBe("unknown");
});
it("binds one-use expiring claims to the exact actor and never accepts a foreign token", () => {
  vi.useFakeTimers();
  try {
    const owner = {},
      foreign = {},
      binding = {};
    const claims = new NativeReviewClaims();
    const token = claims.issue(owner, binding);
    expect(() => claims.consume(foreign, token)).toThrow("NATIVE_REVIEW_REFRESH_REQUIRED");
    expect(claims.consume(owner, token)).toBe(binding);
    expect(() => claims.consume(owner, token)).toThrow("NATIVE_REVIEW_REFRESH_REQUIRED");
    const expired = claims.issue(owner, binding);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(() => claims.consume(owner, expired)).toThrow("NATIVE_REVIEW_REFRESH_REQUIRED");
  } finally {
    vi.useRealTimers();
  }
});
it("accepts qualified targets and rejects path/PR/custom, partial SHA and unsafe branch values", () => {
  for (const target of [
    { type: "uncommittedChanges" },
    { type: "baseBranch", branch: "origin/main" },
    { type: "commit", sha: "a".repeat(40) },
  ])
    expect(NativeReviewTargetSchema.safeParse(target).success).toBe(true);
  for (const target of [
    { type: "path", path: "src/a.ts" },
    { type: "pr", number: 1 },
    { type: "custom", instructions: "review" },
    { type: "commit", sha: "abc123" },
    { type: "baseBranch", branch: "--all" },
    { type: "baseBranch", branch: "main..other" },
    { type: "uncommittedChanges", path: "src" },
  ])
    expect(NativeReviewTargetSchema.safeParse(target).success).toBe(false);
});
