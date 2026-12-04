import { describe, expect, test } from "vitest";
import { planSecureDesktopEnrollment } from "./key-policy";
import { createWebSecureDesktopKeyProvider } from "./web-key-provider";

describe("createWebSecureDesktopKeyProvider", () => {
  test("creates a real non-exportable Ed25519 key and never claims presence", async () => {
    const provider = createWebSecureDesktopKeyProvider();
    if (!provider) {
      // Node without WebCrypto Ed25519: the policy still refuses to invent one.
      expect(provider).toBeUndefined();
      return;
    }
    const candidate = await provider.create();
    expect(candidate.publicKey).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    expect(candidate.presence).toBe("none");
    expect(candidate.hardwareBacked).toBe(false);
    expect(candidate.exportable).toBe(false);
    expect(planSecureDesktopEnrollment("control", candidate)).toMatchObject({
      status: "enrolled",
      mode: "view",
      downgraded: "no-presence",
    });
  });
});
