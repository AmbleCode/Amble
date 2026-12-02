/** @vitest-environment jsdom */
import { createHash, createHmac, webcrypto } from "node:crypto";
import { expect, test, vi } from "vitest";
import {
  OWNER_BROWSER_LAN_PROOF_WINDOW_MS,
  ownerBrowserLanProofMessage,
} from "@getpaseo/protocol/owner-lan";
import { browserLanProof } from "./browser-lan-proof";

test("browser proof matches the host's credential-hash HMAC", async () => {
  vi.stubGlobal("crypto", webcrypto);
  try {
    const credential = "paired-secret";
    const now = 7 * OWNER_BROWSER_LAN_PROOF_WINDOW_MS;
    const expected = createHmac("sha256", createHash("sha256").update(credential).digest())
      .update(ownerBrowserLanProofMessage("host", 7))
      .digest("base64url");
    expect(await browserLanProof(credential, "host", now)).toBe(expected);
    expect(await browserLanProof(credential, "other", now)).not.toBe(expected);
  } finally {
    vi.unstubAllGlobals();
  }
});
