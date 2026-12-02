import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { PreviewAccess } from "./access.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";

const homes: string[] = [];
afterEach(async () => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true });
});
const target = { workspaceId: "w", scriptName: "native-app" };

test("native sharing persists exact target authority and cannot be upgraded to builds or control", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "amble-native-grant-"));
  homes.push(home);
  const store = new PairingSnapshot(home);
  const revoked = vi.fn();
  const access = new PreviewAccess(store, revoked);
  const scope = { projectId: "p", targetId: "android:app:debug", grant: "view" as const };
  expect(() => access.approve("viewer", target, "start-or-attach", scope)).toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  const enrolled = enrollTest(access, access.approve("viewer", target, "attach-only", scope));
  expect(enrolled.nativePreview).toEqual({ target, scope });
  enrolled.nativePreview!.scope.grant = "control";
  enrolled.nativePreview!.target.workspaceId = "other";
  expect(access.authenticate(enrolled.credential).nativeScope).toEqual(scope);
  expect(access.allowsNative(enrolled.id, target, "p", scope.targetId, "view")).toBe(true);
  expect(access.allowsNative(enrolled.id, target, "p", scope.targetId, "control")).toBe(false);
  expect(access.allowsNative(enrolled.id, target, "other", scope.targetId, "view")).toBe(false);
  expect(access.allowsNative(enrolled.id, target, "p", "other", "view")).toBe(false);
  closeTestSnapshots();
  const restored = new PreviewAccess(new PairingSnapshot(home), revoked);
  expect(restored.authenticate(enrolled.credential).nativeScope).toEqual(scope);
  restored.revoke(enrolled.id);
  expect(revoked).toHaveBeenCalledWith(enrolled.id);
  expect(() => restored.authenticate(enrolled.credential)).toThrow("PREVIEW_ACCESS_DENIED");
});

test("ordinary web grants never imply native authority and stripping native scope cannot widen access", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "amble-native-grant-"));
  homes.push(home);
  const store = new PairingSnapshot(home);
  const access = new PreviewAccess(store, () => {});
  const web = enrollTest(access, access.approve("web", target, "attach-only"));
  expect(web).not.toHaveProperty("nativePreview");
  expect(access.allowsNative(web.id, target, "p", "t", "view")).toBe(false);
  const native = enrollTest(
    access,
    access.approve("native", target, "attach-only", {
      projectId: "p",
      targetId: "t",
      grant: "control",
    }),
  );
  store.transaction((state) => {
    const device = state.previews.find((entry) => entry.id === native.id)!;
    delete device.nativeScope;
  });
  expect(() => access.authenticate(native.credential)).toThrow("PREVIEW_ACCESS_DENIED");
  expect(access.authenticate(web.credential).id).toBe(web.id);
});
