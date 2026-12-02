import { expect, test, vi } from "vitest";
import { createAccountVerificationHandler } from "./verification-handler.js";

function fixture() {
  const deps = {
    trusted: vi.fn(() => true),
    identity: vi.fn(async () => ({
      userId: "fixture-user",
      generation: 1,
      accessToken: "private",
      signal: new AbortController().signal,
    })),
    current: vi.fn(() => true),
    read: vi.fn(async (_identity: { accessToken: string }) => true),
  };
  return { deps, handler: createAccountVerificationHandler(deps) };
}
test("untrusted verification calls fail before identity or dispatch", async () => {
  const { deps, handler } = fixture();
  deps.trusted.mockReturnValue(false);
  await expect(handler({})).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(deps.identity).not.toHaveBeenCalled();
  expect(deps.read).not.toHaveBeenCalled();
});
test("verification uses Main identity and returns only the server flag", async () => {
  const { deps, handler } = fixture();
  expect(await handler({})).toBe(true);
  expect(deps.read.mock.calls[0][0].accessToken).toBe("private");
  deps.read.mockResolvedValue(false);
  expect(await handler({})).toBe(false);
});
test("retired accounts stop dispatch and late successful or failed replies", async () => {
  const { deps, handler } = fixture();
  deps.current.mockReturnValue(false);
  await expect(handler({})).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(deps.read).not.toHaveBeenCalled();
  deps.current.mockReturnValue(true);
  deps.read.mockImplementation(async () => {
    deps.current.mockReturnValue(false);
    return true;
  });
  await expect(handler({})).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  deps.current.mockReturnValue(true);
  deps.read.mockImplementation(async () => {
    deps.current.mockReturnValue(false);
    throw new Error("private");
  });
  await expect(handler({})).rejects.toThrow(/^ACCOUNT_AUTH_REQUIRED$/);
});
test("verification failures and malformed flags expose only a bounded code", async () => {
  const { deps, handler } = fixture();
  deps.read.mockRejectedValue(new Error("private service detail"));
  await expect(handler({})).rejects.toThrow(/^ACCOUNT_VERIFICATION_UNAVAILABLE$/);
  deps.read.mockResolvedValue("true" as unknown as boolean);
  await expect(handler({})).rejects.toThrow(/^ACCOUNT_VERIFICATION_UNAVAILABLE$/);
});
