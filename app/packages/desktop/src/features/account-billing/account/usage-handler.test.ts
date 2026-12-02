import { expect, test, vi } from "vitest";
import { createAccountUsageHandler } from "./usage-handler.js";
import type { AccountUsage } from "@getpaseo/protocol/account-usage";
const userId = "11111111-1111-4111-8111-111111111111";
const report = { userId } as AccountUsage;
function fixture() {
  const deps = {
    trusted: vi.fn(() => true),
    identity: vi.fn(async () => ({
      userId,
      generation: 1,
      accessToken: "private",
      signal: new AbortController().signal,
    })),
    current: vi.fn(() => true),
    read: vi.fn(async () => report),
  };
  return { deps, handler: createAccountUsageHandler(deps) };
}
test("untrusted frames fail before identity/dispatch", async () => {
  const { deps, handler } = fixture();
  deps.trusted.mockReturnValue(false);
  await expect(handler({})).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(deps.identity).not.toHaveBeenCalled();
  expect(deps.read).not.toHaveBeenCalled();
});
test("authorized read uses Main's identity", async () => {
  const { deps, handler } = fixture();
  expect(await handler({})).toBe(report);
  expect(deps.read.mock.calls[0][0].accessToken).toBe("private");
});
test("account switch fences both success and failure", async () => {
  const { deps, handler } = fixture();
  deps.current.mockReturnValue(false);
  await expect(handler({})).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  deps.read.mockRejectedValue(new Error("secret backend details"));
  await expect(handler({})).rejects.toThrow(/^ACCOUNT_AUTH_REQUIRED$/);
});
test("service errors expose only bounded codes", async () => {
  const { deps, handler } = fixture();
  deps.read.mockRejectedValue(new Error("secret backend details"));
  await expect(handler({})).rejects.toThrow(/^ACCOUNT_REQUEST_FAILED$/);
});
test("reply for another account is refused", async () => {
  const { deps, handler } = fixture();
  deps.read.mockResolvedValue({ ...report, userId: "other" });
  await expect(handler({})).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
