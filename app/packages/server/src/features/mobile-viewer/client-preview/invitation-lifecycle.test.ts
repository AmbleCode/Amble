import { enrollTest } from "../../pairing/client-identity/testing.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { readFile, rm as originalrm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PreviewAccess } from "./access.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

const target = { workspaceId: "workspace-a", scriptName: "app" };
const unrelatedTarget = { workspaceId: "workspace-b", scriptName: "app" };

async function makeAccess() {
  const home = await createTempDir("amble-preview-invitation-lifecycle-", { cleanup: "manual" });
  return { home, access: new PreviewAccess(new PairingSnapshot(home), () => undefined) };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("app-viewer invitation lifecycle", () => {
  test("accepts immediately before expiry and rejects exactly at expiry", async () => {
    const { home, access } = await makeAccess();
    const issuedAt = Date.parse("2026-01-01T00:00:00.000Z");
    vi.useFakeTimers({ now: issuedAt });
    try {
      const beforeExpiry = access.approve("Before expiry", target);
      vi.setSystemTime(issuedAt + 300000 - 1);
      const enrolled = enrollTest(access, beforeExpiry);
      expect(access.authenticate(enrolled.credential).target).toEqual(target);

      const atExpiry = access.approve("At expiry", target);
      vi.setSystemTime(issuedAt + 300000 - 1 + 300000);
      expect(() => enrollTest(access, atExpiry)).toThrow("PREVIEW_ACCESS_DENIED");
      expect(() => enrollTest(access, atExpiry)).toThrow("PREVIEW_ACCESS_DENIED");
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });

  test("consumes a code once and does not persist invitation secrets", async () => {
    const { home, access } = await makeAccess();
    try {
      const code = access.approve("Phone", target);
      const enrolled = enrollTest(access, code);

      expect(() => enrollTest(access, code)).toThrow("PREVIEW_ACCESS_DENIED");
      expect(access.authenticate(enrolled.credential).target).toEqual(target);
      expect(await readFile(path.join(home, "client-pairings.v1.sqlite"), "utf8")).not.toContain(
        code,
      );
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });

  test("replaces pending invitations per target while preserving other targets and devices", async () => {
    const { home, access } = await makeAccess();
    try {
      const existing = enrollTest(access, access.approve("Existing", target));
      const oldPending = access.approve("Old", target, "start-or-attach");
      const unrelated = access.approve("Other app", unrelatedTarget);
      const replacement = access.approve("Replacement", target, "attach-only");

      expect(() => enrollTest(access, oldPending)).toThrow("PREVIEW_ACCESS_DENIED");
      const replacementDevice = enrollTest(access, replacement);
      const unrelatedDevice = enrollTest(access, unrelated);

      expect(access.authenticate(existing.credential).target).toEqual(target);
      expect(access.authenticate(replacementDevice.credential).launchPolicy).toBe("attach-only");
      expect(access.authenticate(unrelatedDevice.credential).target).toEqual(unrelatedTarget);
      expect(access.list()).toHaveLength(3);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });

  test("cancels pending invitations idempotently without revoking enrolled clients", async () => {
    const { home, access } = await makeAccess();
    try {
      const enrolled = enrollTest(access, access.approve("Existing", target));
      const pending = access.approve("Pending", target);
      const unrelated = access.approve("Other app", unrelatedTarget);

      access.cancel(target);
      access.cancel(target);

      expect(() => enrollTest(access, pending)).toThrow("PREVIEW_ACCESS_DENIED");
      const other = enrollTest(access, unrelated);
      expect(access.authenticate(enrolled.credential).target).toEqual(target);
      expect(access.authenticate(other.credential).target).toEqual(unrelatedTarget);
      expect(access.list()).toHaveLength(2);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
});

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};
