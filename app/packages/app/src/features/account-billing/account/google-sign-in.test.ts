import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  platform: { OS: "android" },
  constants: { expoConfig: { extra: {} as Record<string, unknown> } },
  missingModule: false,
  random: vi.fn(),
  google: {
    configure: vi.fn(),
    checkPlayServices: vi.fn(),
    presentExplicitSignIn: vi.fn(),
    signOut: vi.fn(),
  },
}));
vi.mock("react-native", () => ({ Platform: fixture.platform }));
vi.mock("expo-constants", () => ({ default: fixture.constants }));
vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: fixture.random,
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: async (_algorithm: string, value: string) =>
    createHash("sha256").update(value).digest("hex"),
}));
const mockSdk = () => {
  if (fixture.missingModule) throw new Error("private-native-module-error");
  return {
    GoogleOneTapSignIn: fixture.google,
    statusCodes: {
      PLAY_SERVICES_NOT_AVAILABLE: "PLAY_SERVICES_NOT_AVAILABLE",
      SIGN_IN_CANCELLED: "SIGN_IN_CANCELLED",
      DEVELOPER_ERROR: "DEVELOPER_ERROR",
    },
  };
};
const webClientId = "123456-fixtureweb.apps.googleusercontent.com";
const iosClientId = "123456-fixtureios.apps.googleusercontent.com";
const identity = { type: "success", data: { idToken: "private-id-token" } };
beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.doMock("react-native-nitro-google-signin", mockSdk);
  fixture.platform.OS = "android";
  fixture.missingModule = false;
  fixture.constants.expoConfig.extra = { googleSignIn: { webClientId, iosClientId } };
  fixture.random.mockResolvedValue(new Uint8Array(32).fill(171));
  fixture.google.signOut.mockResolvedValue(undefined);
  fixture.google.presentExplicitSignIn.mockResolvedValue(identity);
});
afterEach(() => vi.restoreAllMocks());

describe("Google native identity", () => {
  it.each(["android", "ios"])(
    "uses explicit account selection with a hashed per-attempt nonce on %s",
    async (platform) => {
      fixture.platform.OS = platform;
      const { requestGoogleIdentity } = await import("./google-sign-in.native");
      expect(await requestGoogleIdentity(() => true)).toEqual({
        idToken: "private-id-token",
        nonce: "ab".repeat(32),
      });
      expect(fixture.google.configure).toHaveBeenCalledWith({
        webClientId,
        ...(platform === "ios" ? { iosClientId } : {}),
        nonce: createHash("sha256").update("ab".repeat(32)).digest("hex"),
        offlineAccess: false,
        autoSelectOnSignIn: false,
      });
      expect(fixture.google.checkPlayServices).toHaveBeenCalledTimes(
        platform === "android" ? 1 : 0,
      );
      expect(fixture.google.presentExplicitSignIn).toHaveBeenCalledOnce();
      expect(fixture.google.signOut).toHaveBeenCalledOnce();
      fixture.random.mockResolvedValueOnce(new Uint8Array(32).fill(172));
      expect(await requestGoogleIdentity(() => true)).toMatchObject({ nonce: "ac".repeat(32) });
    },
  );

  it.each([
    {},
    { googleSignIn: { webClientId: "invalid" } },
    { fdroidBuild: true, googleSignIn: { webClientId, iosClientId } },
  ])("preserves browser availability when native build configuration is absent", async (extra) => {
    fixture.constants.expoConfig.extra = extra;
    const { requestGoogleIdentity } = await import("./google-sign-in.native");
    expect(await requestGoogleIdentity(() => true)).toBe("unavailable");
    expect(fixture.google.configure).not.toHaveBeenCalled();
  });

  it("requires the iOS client ID without disabling Android", async () => {
    fixture.constants.expoConfig.extra = { googleSignIn: { webClientId } };
    fixture.platform.OS = "ios";
    const { requestGoogleIdentity } = await import("./google-sign-in.native");
    expect(await requestGoogleIdentity(() => true)).toBe("unavailable");
    fixture.platform.OS = "android";
    expect(await requestGoogleIdentity(() => true)).toMatchObject({ idToken: "private-id-token" });
  });

  it("keeps an older native binary usable when the new SDK is absent", async () => {
    fixture.missingModule = true;
    const { requestGoogleIdentity } = await import("./google-sign-in.native");
    expect(await requestGoogleIdentity(() => true)).toBe("unavailable");
    expect(fixture.google.configure).not.toHaveBeenCalled();
  });

  it.each(["cancelled", "SIGN_IN_CANCELLED"])(
    "treats %s as cancellation without browser fallback",
    async (kind) => {
      if (kind === "cancelled")
        fixture.google.presentExplicitSignIn.mockResolvedValue({ type: kind });
      else
        fixture.google.presentExplicitSignIn.mockRejectedValue({
          code: kind,
          message: "private-error",
        });
      const { requestGoogleIdentity } = await import("./google-sign-in.native");
      expect(await requestGoogleIdentity(() => true)).toBeNull();
      expect(fixture.google.signOut).toHaveBeenCalledOnce();
    },
  );

  it("uses browser availability when Play Services cannot support native login", async () => {
    fixture.google.checkPlayServices.mockRejectedValue({
      code: "PLAY_SERVICES_NOT_AVAILABLE",
      message: "private-error",
    });
    const { requestGoogleIdentity } = await import("./google-sign-in.native");
    expect(await requestGoogleIdentity(() => true)).toBe("unavailable");
    expect(fixture.google.presentExplicitSignIn).not.toHaveBeenCalled();
  });

  it.each([null, "", "x".repeat(16385)])(
    "rejects missing or oversized identity tokens and clears SDK state",
    async (idToken) => {
      fixture.google.presentExplicitSignIn.mockResolvedValue({
        type: "success",
        data: { idToken },
      });
      const { requestGoogleIdentity } = await import("./google-sign-in.native");
      await expect(requestGoogleIdentity(() => true)).rejects.toThrow("ACCOUNT_REQUEST_FAILED");
      expect(fixture.google.signOut).toHaveBeenCalledOnce();
    },
  );

  it("redacts provider/setup errors and refuses a session if local SDK cleanup fails", async () => {
    fixture.google.presentExplicitSignIn.mockRejectedValue({
      code: "DEVELOPER_ERROR",
      message: "private-config",
    });
    const { requestGoogleIdentity } = await import("./google-sign-in.native");
    await expect(requestGoogleIdentity(() => true)).rejects.toThrow("ACCOUNT_OAUTH_SETUP_FAILED");
    fixture.google.presentExplicitSignIn.mockResolvedValue(identity);
    fixture.google.signOut.mockRejectedValue(new Error("private-keychain-error"));
    await expect(requestGoogleIdentity(() => true)).rejects.toThrow("ACCOUNT_STORAGE_UNAVAILABLE");
  });

  it("does not open an account picker after an attempt is retired during availability checks", async () => {
    let current = true;
    fixture.google.checkPlayServices.mockImplementation(async () => {
      current = false;
    });
    const { requestGoogleIdentity } = await import("./google-sign-in.native");
    expect(await requestGoogleIdentity(() => current)).toBeNull();
    expect(fixture.google.presentExplicitSignIn).not.toHaveBeenCalled();
  });

  it("serializes native dialogs and discards a retired picker response", async () => {
    let current = true;
    let resolve!: (value: typeof identity) => void;
    fixture.google.presentExplicitSignIn.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const { requestGoogleIdentity } = await import("./google-sign-in.native");
    const pending = requestGoogleIdentity(() => current);
    await vi.waitFor(() => expect(fixture.google.presentExplicitSignIn).toHaveBeenCalledOnce());
    await expect(requestGoogleIdentity(() => true)).rejects.toThrow("ACCOUNT_REQUEST_INVALID");
    current = false;
    resolve(identity);
    expect(await pending).toBeNull();
    expect(fixture.google.signOut).toHaveBeenCalledOnce();
  });
});
