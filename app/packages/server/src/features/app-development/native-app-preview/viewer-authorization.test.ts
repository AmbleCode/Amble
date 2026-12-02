import { expect, test, vi } from "vitest";
import type { NativePreviewOwnerGrantScope } from "@getpaseo/protocol/native-preview";
import { createNativeViewerAuthorization } from "./viewer-authorization.js";

const request = {
  principalId: "remote:owner",
  projectId: "project",
  workspaceId: "workspace",
  targetId: "target",
  grant: "control" as const,
};
const scope: NativePreviewOwnerGrantScope = {
  projectId: "project",
  workspaceId: "workspace",
  targetId: "target",
  grant: "control",
};

test("app-only grants bind the exact preview tab rather than another instance of its target", async () => {
  const allowsNative = vi.fn((_device, target) => target.scriptName === "native-target-phone");
  const authorize = createNativeViewerAuthorization({
    ownerNativeGrant: () => false,
    allowsNative,
  });
  const input = { ...request, principalId: "direct:app-device", scriptName: "native-target-phone" };
  expect((await authorize(input))()).toBe(true);
  await expect(authorize({ ...input, scriptName: "native-target-tablet" })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  await expect(authorize({ ...input, scriptName: "native-target" })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});

/**
 * F5 (security review 2026-09-20) recorded that this boundary authorized a
 * `remote:` principal on `workspace.read` + `workspace.write` + project
 * membership. ADR-0038 replaced that with an explicit grant. The tests below
 * assert the new rule and the denials it must hold; the pairing and
 * workspace-permission cases that used to be the happy path are now the denial
 * they should have been.
 */
test.each(["", "local:", "direct:"])(
  "owner principals need an explicit native grant over %s and it is rechecked live",
  async (prefix) => {
    const granted = { ...scope };
    const ownerNativeGrant = vi.fn(
      (_id: string, requested: NativePreviewOwnerGrantScope) =>
        requested.projectId === granted.projectId &&
        requested.workspaceId === granted.workspaceId &&
        requested.targetId === granted.targetId,
    );
    const allowsNative = vi.fn(() => false);
    const authorize = createNativeViewerAuthorization({ ownerNativeGrant, allowsNative });
    const allowed = await authorize({ ...request, principalId: `${prefix}remote:owner` });
    expect(allowed()).toBe(true);
    expect(ownerNativeGrant).toHaveBeenLastCalledWith("owner", scope);
    expect(allowsNative).not.toHaveBeenCalled();
    // Live, not cached: withdrawing the grant stops the next frame.
    granted.projectId = "other";
    expect(allowed()).toBe(false);
    await expect(authorize({ ...request, principalId: `${prefix}remote:owner` })).rejects.toThrow(
      "NATIVE_TARGET_DENIED",
    );
  },
);

test("the owner grant check receives the exact project, workspace, target and level", async () => {
  const ownerNativeGrant = vi.fn(() => true);
  const authorize = createNativeViewerAuthorization({
    ownerNativeGrant,
    allowsNative: () => false,
  });
  await authorize({ ...request, grant: "view" });
  expect(ownerNativeGrant).toHaveBeenLastCalledWith("owner", { ...scope, grant: "view" });
});

test("a denying owner grant check refuses admission and never consults the app-only store", async () => {
  // Whether workspace permission is present is decided inside the grant check
  // against the live record; this boundary only sees its verdict. See
  // owner-native-authority.test.ts for the workspace-permission denials.
  const ownerNativeGrant = vi.fn(() => false);
  const allowsNative = vi.fn(() => false);
  const authorize = createNativeViewerAuthorization({ ownerNativeGrant, allowsNative });
  await expect(authorize(request)).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(ownerNativeGrant).toHaveBeenLastCalledWith("owner", scope);
  expect(allowsNative).not.toHaveBeenCalled();
});

test("a failing or throwing owner grant lookup denies", async () => {
  for (const ownerNativeGrant of [
    () => {
      throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED");
    },
    () => undefined as unknown as boolean,
  ]) {
    const authorize = createNativeViewerAuthorization({
      ownerNativeGrant: ownerNativeGrant as never,
      allowsNative: () => true,
    });
    await expect(authorize(request)).rejects.toThrow("NATIVE_TARGET_DENIED");
  }
});

test("an owner principal cannot fall through to the app-only grant store", async () => {
  const allowsNative = vi.fn(() => true);
  const authorize = createNativeViewerAuthorization({
    ownerNativeGrant: () => false,
    allowsNative,
  });
  await expect(authorize(request)).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(allowsNative).not.toHaveBeenCalled();
});

test("app viewers require an exact live native grant including requested control", async () => {
  let live = true;
  const ownerNativeGrant = vi.fn(() => {
    throw new Error();
  });
  const allowsNative = vi.fn(
    (id, target, project, nativeTarget, grant) =>
      live &&
      id === "viewer" &&
      target.workspaceId === "workspace" &&
      target.scriptName === "native-target" &&
      project === "project" &&
      nativeTarget === "target" &&
      grant === "view",
  );
  const authorize = createNativeViewerAuthorization({ ownerNativeGrant, allowsNative });
  await expect(authorize({ ...request, principalId: "direct:viewer" })).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  const allowed = await authorize({ ...request, principalId: "direct:viewer", grant: "view" });
  expect(allowed()).toBe(true);
  expect(ownerNativeGrant).not.toHaveBeenCalled();
  live = false;
  expect(allowed()).toBe(false);
});

test("an app-only view grant is not promoted to control by the app-only path", async () => {
  const allowsNative = vi.fn((_id, _target, _project, _nativeTarget, grant) => grant === "view");
  const authorize = createNativeViewerAuthorization({
    ownerNativeGrant: () => false,
    allowsNative,
  });
  const allowed = await authorize({ ...request, principalId: "local:viewer", grant: "view" });
  expect(allowed()).toBe(true);
  await expect(
    authorize({ ...request, principalId: "local:viewer", grant: "control" }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
});
