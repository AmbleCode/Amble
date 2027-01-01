import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import { rmSync as originalRmSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RemoteAccess } from "./access.js";
import { PreviewAccess } from "../../mobile-viewer/client-preview/access.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  verifiedTestIdentity,
} from "../../pairing/client-identity/testing.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { createTempDirSync } from "../../../test-utils/temp-dir.js";

const targetA = { workspaceId: "workspace-a", scriptName: "app" };
const targetB = { workspaceId: "workspace-b", scriptName: "app" };

function setup() {
  const home = createTempDirSync("amble-invitation-boundary-", { cleanup: "manual" });
  const store = new PairingSnapshot(home);
  const owner = new RemoteAccess(store, () => {});
  const preview = new PreviewAccess(store, () => {});
  return { home, owner, preview };
}

/** The Developer invitation kind is retired (ADR-0146); this is only a Developer-shaped code. */
function developerShapedCode(seed: string) {
  return seed.repeat(43).slice(0, 43);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("invitation type boundaries", () => {
  test("a viewer code cannot redeem owner or developer access", () => {
    const { home, owner, preview } = setup();
    try {
      const viewerCode = preview.approve("Viewer", targetA);
      expect(() => enrollTest(owner, viewerCode)).toThrow("DEVELOPER_INVITATION_DENIED");
      expect(() =>
        owner.enrollOwner(viewerCode, verifiedTestIdentity(viewerCode, "owner.enroll")),
      ).toThrow("OWNER_INVITATION_DENIED");
      // The viewer invitation is untouched: it still redeems exactly its own scope.
      const enrolled = enrollTest(preview, viewerCode);
      expect(preview.authenticate(enrolled.credential).target).toEqual(targetA);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("owner and developer codes cannot redeem viewer access", () => {
    const { home, owner, preview } = setup();
    try {
      const ownerCode = owner.approve({ permissions: [...OWNER_PERMISSIONS] }).code;
      const developerCode = developerShapedCode("d");
      expect(() =>
        preview.enroll(ownerCode, verifiedTestIdentity(ownerCode, "preview.enroll")),
      ).toThrow("PREVIEW_ACCESS_DENIED");
      expect(() =>
        preview.enroll(developerCode, verifiedTestIdentity(developerCode, "preview.enroll")),
      ).toThrow("PREVIEW_ACCESS_DENIED");
      // The owner invitation is untouched; the retired Developer-shaped code never redeems.
      expect(enrollTest(owner, ownerCode).permissions).toEqual(
        invitationPermissions(OWNER_PERMISSIONS),
      );
      expect(() => enrollTest(owner, developerCode)).toThrow("DEVELOPER_INVITATION_DENIED");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("owner-only and developer-only redemption reject the other kind", () => {
    const { home, owner } = setup();
    try {
      const ownerCode = owner.approve({ permissions: [...OWNER_PERMISSIONS] }).code;
      const developerCode = developerShapedCode("d");
      expect(() =>
        owner.enrollReviewer(ownerCode, verifiedTestIdentity(ownerCode, "owner.enroll")),
      ).toThrow("DEVELOPER_INVITATION_DENIED");
      expect(() =>
        owner.enrollOwner(developerCode, verifiedTestIdentity(developerCode, "owner.enroll")),
      ).toThrow("OWNER_INVITATION_DENIED");
      expect(owner.isOwnerInvitationActive(ownerCode)).toBe(true);
      expect(owner.isOwnerInvitationActive(developerCode)).toBe(false);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("grants are server-authoritative: scope comes from the record, not client fields", () => {
    const { home, owner, preview } = setup();
    try {
      const fullOwner = enrollTest(
        owner,
        owner.approve({ permissions: [...OWNER_PERMISSIONS] }).code,
      );
      expect(fullOwner.permissions).toEqual(invitationPermissions(OWNER_PERMISSIONS));
      expect(fullOwner).not.toHaveProperty("developer");

      const viewer = enrollTest(preview, preview.approve("Viewer", targetA));
      expect(preview.authenticate(viewer.credential).target).toEqual(targetA);
      expect(preview.allows(viewer.id, targetA)).toBe(true);
      expect(preview.allows(viewer.id, targetB)).toBe(false);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("issued invitations are unique per issuance and single-use", () => {
    const { home, owner, preview } = setup();
    try {
      const firstOwner = owner.approve({ permissions: [...OWNER_PERMISSIONS] }).code;
      const secondOwner = owner.approve({ permissions: [...OWNER_PERMISSIONS] }).code;
      expect(secondOwner).not.toBe(firstOwner);

      const firstViewer = preview.approve("First", targetA);
      const secondViewer = preview.approve("Second", targetB);
      expect(secondViewer).not.toBe(firstViewer);

      enrollTest(owner, firstOwner);
      expect(() => enrollTest(owner, firstOwner)).toThrow("OWNER_INVITATION_DENIED");
      enrollTest(preview, firstViewer);
      expect(() => enrollTest(preview, firstViewer)).toThrow("PREVIEW_ACCESS_DENIED");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("expired owner, developer, and viewer invitations are rejected", () => {
    const { home, owner, preview } = setup();
    const issuedAt = Date.parse("2026-01-01T00:00:00.000Z");
    vi.useFakeTimers({ now: issuedAt });
    try {
      const ownerCode = owner.approve({ permissions: [...OWNER_PERMISSIONS] }).code;
      const developerCode = developerShapedCode("d");
      const viewerCode = preview.approve("Viewer", targetA);
      vi.setSystemTime(issuedAt + 300000);
      expect(() => enrollTest(owner, ownerCode)).toThrow("OWNER_INVITATION_DENIED");
      expect(() => enrollTest(owner, developerCode)).toThrow("DEVELOPER_INVITATION_DENIED");
      expect(() => enrollTest(preview, viewerCode)).toThrow("PREVIEW_ACCESS_DENIED");
      expect(owner.isOwnerInvitationActive(ownerCode)).toBe(false);
    } finally {
      vi.useRealTimers();
      rmSync(home, { recursive: true, force: true });
    }
  });
});

const rmSync: typeof originalRmSync = (...args) => {
  closeTestSnapshots();
  return originalRmSync(...args);
};
