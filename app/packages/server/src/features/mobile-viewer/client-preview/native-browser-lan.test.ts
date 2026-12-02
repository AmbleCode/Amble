import { createHash, createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import {
  NATIVE_PREVIEW_CREDENTIAL_CONTEXT,
  nativeBrowserLanProofMessage,
  nativeBrowserLanProofToken,
  type NativeBrowserLanBinding,
} from "@getpaseo/protocol/native-browser-lan";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { PreviewAccess } from "./access.js";
import { allowsNativeBrowserLanProof } from "./native-browser-lan.js";
const binding: NativeBrowserLanBinding = {
  serverId: "host",
  deviceId: "device-1",
  projectId: "project-1",
  workspaceId: "workspace-1",
  scriptName: "native-target",
  targetId: "target-1",
  grant: "view",
};
const hash = (credential: string) =>
  createHash("sha256").update(`${NATIVE_PREVIEW_CREDENTIAL_CONTEXT}\0${credential}`).digest("hex");
function proofFor(credential: string, scope = binding, window = 100) {
  const signature = createHmac("sha256", Buffer.from(hash(credential), "hex"))
    .update(nativeBrowserLanProofMessage(scope, window))
    .digest("base64url");
  return nativeBrowserLanProofToken(scope.deviceId, window, signature);
}
test("native upgrade proof requires the full grant and a bounded time window", () => {
  const credential = "saved-native-credential";
  const proof = proofFor(credential);
  const input = { proof, binding, credentialHash: hash(credential), now: 100 * 30_000 };
  expect(allowsNativeBrowserLanProof(input)).toBe(true);
  for (const now of [99 * 30_000, 101 * 30_000])
    expect(allowsNativeBrowserLanProof({ ...input, now })).toBe(true);
  for (const now of [98 * 30_000, 102 * 30_000, NaN, Infinity, -1, 1.5])
    expect(allowsNativeBrowserLanProof({ ...input, now })).toBe(false);
  for (const field of [
    "serverId",
    "deviceId",
    "projectId",
    "workspaceId",
    "scriptName",
    "targetId",
  ] as const)
    expect(
      allowsNativeBrowserLanProof({ ...input, binding: { ...binding, [field]: "other" } }),
    ).toBe(false);
  expect(allowsNativeBrowserLanProof({ ...input, binding: { ...binding, grant: "control" } })).toBe(
    false,
  );
  expect(
    allowsNativeBrowserLanProof({
      ...input,
      credentialHash: createHash("sha256").update(credential).digest("hex"),
    }),
  ).toBe(false);
  for (const bad of ["", "owner-proof", proof + "x", proof.replace(".100.", ".0100.")])
    expect(allowsNativeBrowserLanProof({ ...input, proof: bad })).toBe(false);
});
test("saved native proof survives single-use enrollment and is revoked with its exact device", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-native-browser-proof-"));
  try {
    const store = new PairingSnapshot(home);
    const access = new PreviewAccess(store, () => undefined);
    const target = { workspaceId: binding.workspaceId, scriptName: binding.scriptName };
    const code = access.approve("Native viewer", target, "attach-only", {
      projectId: binding.projectId,
      targetId: binding.targetId,
      grant: binding.grant,
    });
    const invitationToken = access.browserLanTokenFor(code)!;
    const device = enrollTest(access, code);
    const scope = { ...binding, deviceId: device.id };
    const proof = proofFor(device.credential, scope);
    expect(access.allowsBrowserLan(invitationToken)).toBe(false);
    expect(() => enrollTest(access, code)).toThrow("PREVIEW_ACCESS_DENIED");
    expect(access.allowsNativeBrowserLan(proof, binding.serverId, 100 * 30_000)).toBe(true);
    expect(access.allowsNativeBrowserLan(proof, "other-host", 100 * 30_000)).toBe(false);
    expect(
      access.allowsNativeBrowserLan(
        proofFor(device.credential, { ...scope, grant: "control" }),
        binding.serverId,
        100 * 30_000,
      ),
    ).toBe(false);
    const nonNative = enrollTest(
      access,
      access.approve("Web viewer", { ...target, scriptName: "web" }),
    );
    expect(
      access.allowsNativeBrowserLan(
        proofFor(nonNative.credential, { ...scope, deviceId: nonNative.id }),
        binding.serverId,
        100 * 30_000,
      ),
    ).toBe(false);
    store.transaction((state) => {
      const saved = state.previews.find((entry) => entry.id === device.id)!;
      saved.nativeScope = { ...saved.nativeScope!, targetId: "new-target" };
    });
    expect(access.allowsNativeBrowserLan(proof, binding.serverId, 100 * 30_000)).toBe(false);
    access.revoke(device.id);
    const changedScope = { ...scope, targetId: "new-target" };
    expect(
      access.allowsNativeBrowserLan(
        proofFor(device.credential, changedScope),
        binding.serverId,
        100 * 30_000,
      ),
    ).toBe(false);
  } finally {
    closeTestSnapshots();
    await rm(home, { recursive: true, force: true });
  }
});
