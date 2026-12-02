import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import { requestAppleIdentity } from "./apple-sign-in.ios";
const apple = vi.hoisted(() => ({
  isAvailableAsync: vi.fn(),
  signInAsync: vi.fn(),
  AppleAuthenticationScope: { EMAIL: 0 },
}));
vi.mock("expo-apple-authentication", () => apple);
vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: async (length: number) => new Uint8Array(length).fill(171),
  randomUUID: () => "fixture-state",
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: async (_algorithm: string, text: string) =>
    createHash("sha256").update(text).digest("hex"),
}));
beforeEach(() => {
  vi.resetAllMocks();
  apple.isAvailableAsync.mockResolvedValue(true);
});
test("binds Apple's credential to a fresh hashed nonce and matching state", async () => {
  apple.signInAsync.mockResolvedValue({
    identityToken: "private-id-token",
    state: "fixture-state",
  });
  const result = await requestAppleIdentity();
  expect(result).toEqual({ idToken: "private-id-token", nonce: "ab".repeat(32) });
  expect(apple.signInAsync).toHaveBeenCalledWith({
    requestedScopes: [0],
    state: "fixture-state",
    nonce: createHash("sha256").update(result!.nonce).digest("hex"),
  });
});
test.each([
  { identityToken: null, state: "fixture-state" },
  { identityToken: "private-id-token", state: "substituted" },
])("refuses missing tokens and mismatched state", async (credential) => {
  apple.signInAsync.mockResolvedValue(credential);
  await expect(requestAppleIdentity()).rejects.toThrow("ACCOUNT_REQUEST_FAILED");
});
test("returns cancellation without exposing Apple's errors", async () => {
  apple.signInAsync.mockRejectedValue({ code: "ERR_REQUEST_CANCELED", message: "private" });
  expect(await requestAppleIdentity()).toBeNull();
  apple.signInAsync.mockRejectedValue(new Error("private"));
  await expect(requestAppleIdentity()).rejects.toThrow("ACCOUNT_REQUEST_FAILED");
});
test("does not open authentication on an unsupported device", async () => {
  apple.isAvailableAsync.mockResolvedValue(false);
  await expect(requestAppleIdentity()).rejects.toThrow("ACCOUNT_PROVIDER_UNAVAILABLE");
  expect(apple.signInAsync).not.toHaveBeenCalled();
});
