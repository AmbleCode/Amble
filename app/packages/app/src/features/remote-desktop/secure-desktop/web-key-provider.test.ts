import { describe, expect, test } from "vitest";
import { planSecureDesktopEnrollment } from "./key-policy";
import { createWebSecureDesktopKeyProvider } from "./web-key-provider";

describe("createWebSecureDesktopKeyProvider", () => {
  test("creates a real non-exportable P-256 key and never claims presence", async () => {
    const provider = createWebSecureDesktopKeyProvider();
    if (!provider) {
      // No WebCrypto: the policy still refuses to invent a key.
      expect(provider).toBeUndefined();
      return;
    }
    const candidate = await provider.create();
    expect(candidate.publicKey).toMatch(/^B[A-P][A-Za-z0-9+/]{85}=$/);
    expect(candidate.presence).toBe("none");
    expect(candidate.keyProtection).toBe("software");
    expect(candidate.exportable).toBe(false);
    expect(planSecureDesktopEnrollment("control", candidate)).toEqual({
      status: "refused",
      code: "SECURE_DESKTOP_VIEW_ONLY_NOT_AVAILABLE",
    });
  });
});
