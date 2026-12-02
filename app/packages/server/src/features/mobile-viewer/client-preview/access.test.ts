import { enrollTest, verifiedTestIdentity } from "../../pairing/client-identity/testing.js";
import { createSigningIdentity } from "@getpaseo/relay/e2ee";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { mkdtemp, rm as originalrm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { TIER_LIMITS } from "../../account-billing/entitlements/tier-limits.js";
import { PreviewAccess } from "./access.js";

// pairingComputerLabel() falls back to "This computer" only when the host
// reports no name. Stub the empty case so the assertion is independent of
// the machine running the suite.
vi.mock("node:os", async (importOriginal) => {
  const os = await importOriginal<typeof import("node:os")>();
  return { ...os, hostname: () => "" };
});

const withDeviceCap = (pairedDevices: number) => () => ({
  ...TIER_LIMITS.free,
  pairedDevices,
});

test("pending invitations reserve device capacity so enrollment cannot corrupt restart storage", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-preview-capacity-"));
  const target = { workspaceId: "project", scriptName: "app" };
  try {
    await writeFile(
      path.join(home, "client-preview-access.json"),
      JSON.stringify(
        Array.from({ length: 255 }, (_, index) => ({
          id: `device-${index}`,
          label: `Viewer ${index}`,
          target,
          revoked: false,
          hash: createHash("sha256").update(`fixture-${index}`).digest("hex"),
        })),
      ),
    );
    const access = new PreviewAccess(
      new PairingSnapshot(home),
      () => undefined,
      withDeviceCap(256),
    );
    const identity = createSigningIdentity();
    access.link("fixture-0", verifiedTestIdentity("fixture-0", "preview.link", identity));
    const last = access.approve("Last available device", target);
    expect(() => access.approve("Over capacity", target)).toThrow("PREVIEW_ACCESS_UNAVAILABLE");
    const enrolled = access.enroll(last, verifiedTestIdentity(last, "preview.enroll", identity));
    expect(access.list().find((device) => device.id === enrolled.id)).toEqual(
      expect.objectContaining({ pairedBy: "This computer", pairedAt: expect.any(Number) }),
    );
    access.markSeen(enrolled.id);
    expect(access.list().find((device) => device.id === enrolled.id)?.lastSeenAt).toEqual(
      expect.any(Number),
    );
    expect(() => enrollTest(access, last)).toThrow("PREVIEW_ACCESS_DENIED");
    const restarted = new PreviewAccess(
      new PairingSnapshot(home),
      () => undefined,
      withDeviceCap(256),
    );
    expect(restarted.list()).toHaveLength(256);
    expect(restarted.authenticate(enrolled.credential).id).toBe(enrolled.id);
    expect(() => restarted.approve("Still over capacity", target)).toThrow(
      "PREVIEW_ACCESS_UNAVAILABLE",
    );
  } finally {
    // mkdtemp returns this test's newly allocated directory, never an existing profile.
    await rm(home, { recursive: true, force: true });
  }
});

test("a tier's paired-device cap refuses new pairings and frees capacity on revoke", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-preview-device-cap-"));
  const target = { workspaceId: "project", scriptName: "app" };
  try {
    await writeFile(
      path.join(home, "client-preview-access.json"),
      JSON.stringify(
        Array.from({ length: TIER_LIMITS.free.pairedDevices }, (_, index) => ({
          id: `device-${index}`,
          label: `Viewer ${index}`,
          target,
          revoked: false,
          hash: createHash("sha256").update(`fixture-${index}`).digest("hex"),
        })),
      ),
    );
    // Default (fail-closed Free) limits cap pairings at 20.
    const access = new PreviewAccess(new PairingSnapshot(home), () => undefined);
    expect(() => access.approve("Over cap", target)).toThrow("PAIRING_LIMIT_REACHED");
    access.revoke("device-0");
    expect(access.approve("Now fits", target)).toEqual(expect.any(String));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("a LAN browser bearer is admitted only while its own invitation is live", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-preview-lan-token-"));
  const target = { workspaceId: "project", scriptName: "app" };
  try {
    const access = new PreviewAccess(new PairingSnapshot(home), () => undefined);
    // No invitation exists yet, so nothing may be admitted.
    expect(access.allowsBrowserLan("a".repeat(48))).toBe(false);
    expect(access.browserLanTokenFor("no-such-code")).toBeUndefined();

    const code = access.approve("Phone", target);
    const token = access.browserLanTokenFor(code);
    expect(token).toMatch(/^[a-f0-9]{48}$/);
    expect(access.allowsBrowserLan(token!)).toBe(true);

    // Two invitations never share a bearer.
    const other = access.approve("Other app", { ...target, scriptName: "other" });
    expect(access.browserLanTokenFor(other)).not.toBe(token);
    expect(access.allowsBrowserLan("f".repeat(48))).toBe(false);

    // Malformed and near-miss values fail closed at the authority.
    for (const candidate of ["", "short", token!.toUpperCase(), token!.slice(0, 47), `${token!}a`])
      expect(access.allowsBrowserLan(candidate)).toBe(false);

    // Redeeming the invitation retires its bearer with it.
    enrollTest(access, code);
    expect(access.allowsBrowserLan(token!)).toBe(false);
    expect(access.browserLanTokenFor(code)).toBeUndefined();

    // So does replacing a pending invitation for the same target.
    const replaced = access.approve("Phone again", target);
    const replacedToken = access.browserLanTokenFor(replaced);
    access.approve("Replacement", target);
    expect(access.allowsBrowserLan(replacedToken!)).toBe(false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
