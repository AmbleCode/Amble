import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";
import { createPreviewAccessManagement } from "./access-management.js";

const homes: string[] = [];
const hosts: PrivatePreviewHost[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const host of hosts.splice(0)) host.close();
  closeTestSnapshots();
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});
const target = { workspaceId: "notes", scriptName: "web" };
const offer = {
  version: 2 as const,
  serverId: "host",
  daemonPublicKeyB64: "key",
  direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.8", port: 6791 },
};
function fixture() {
  const home = mkdtempSync(path.join(tmpdir(), "amble-preview-access-owner-"));
  homes.push(home);
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => null,
    launch: async () => {},
    isConfiguredService: async () => true,
  });
  hosts.push(host);
  const deps = {
    host,
    targets: vi.fn(async () => [{ ...target, title: "Notes", sourcePath: "private-path" }]),
    nativeTargets: async () => [],
    available: vi.fn(async () => true),
    streamSources: vi.fn(async () => [
      { id: "notes-stream", displayLabel: "Notes", targetRef: "private-path" },
    ]),
    offer: vi.fn(() => offer),
  };
  const service = createPreviewAccessManagement(deps);
  const approve = vi.spyOn(host.access, "approve");
  return { host, deps, service, approve };
}
const allowed = () => {};
test("reads display-only state and reuses host selection and grant owners without minting", async () => {
  const f = fixture();
  f.host.viewerApps.set(target, null);
  const enrolled = enrollTest(f.host.access, f.host.access.approve("Existing", target));
  f.approve.mockClear();
  const state = await f.service.state(allowed);
  expect(state.targets).toEqual([{ ...target, title: "Notes", available: true }]);
  expect(state.streamSources).toEqual([{ id: "notes-stream", displayLabel: "Notes" }]);
  expect(state.selections).toEqual([target]);
  expect(state.devices).toContainEqual(
    expect.objectContaining({ id: enrolled.id, label: "Existing", ...target }),
  );
  expect(JSON.stringify(state)).not.toContain("private-path");
  expect(JSON.stringify(state)).not.toContain(enrolled.credential);
  expect(f.approve).not.toHaveBeenCalled();
});
test("issues the existing five-minute single-use code with the exact app and stream scope", async () => {
  const f = fixture();
  vi.useFakeTimers({ now: Date.parse("2026-10-09T10:00:00Z") });
  const invitation = await f.service.approve(
    { ...target, label: "Phone", streamScope: { sourceId: "notes-stream", grant: "view" } },
    allowed,
  );
  expect(invitation.offer).toMatchObject({
    ...offer,
    direct: { browserToken: expect.stringMatching(/^[a-f0-9]{48}$/) },
  });
  const enrolled = enrollTest(f.host.access, invitation.code);
  expect(f.host.access.authenticate(enrolled.credential)).toMatchObject({
    target,
    streamScope: { sourceId: "notes-stream", grant: "view" },
  });
  expect(f.host.access.authenticate(enrolled.credential)).not.toHaveProperty("desktopAccess");
  expect(() => enrollTest(f.host.access, invitation.code)).toThrow("PREVIEW_ACCESS_DENIED");
  const expired = await f.service.approve({ ...target, label: "Expired" }, allowed);
  vi.advanceTimersByTime(300000);
  expect(() => enrollTest(f.host.access, expired.code)).toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.service.revoke({ deviceId: enrolled.id }, allowed)).toEqual({ ok: true });
  expect(() => f.host.access.authenticate(enrolled.credential)).toThrow("PREVIEW_ACCESS_DENIED");
});
test("rejects unknown, unready and fabricated stream targets before issuance", async () => {
  const f = fixture();
  await expect(
    f.service.approve({ ...target, scriptName: "unknown", label: "Phone" }, allowed),
  ).rejects.toThrow("PREVIEW_TARGET_DENIED");
  f.deps.available.mockResolvedValueOnce(false);
  await expect(f.service.approve({ ...target, label: "Phone" }, allowed)).rejects.toThrow(
    "PREVIEW_TARGET_DENIED",
  );
  await expect(
    f.service.approve(
      { ...target, label: "Phone", streamScope: { sourceId: "fake", grant: "control" } },
      allowed,
    ),
  ).rejects.toThrow("PREVIEW_TARGET_DENIED");
  expect(f.approve).not.toHaveBeenCalled();
});
test("preserves the existing published-build, download and version metadata owners", async () => {
  const f = fixture();
  const built = {
    workspaceId: "notes",
    scriptName: "amble-local-publish:notes",
    title: "Notes build",
    buildVersion: { appId: "notes", releaseId: "release", createdAt: "2026-10-09T10:00:00Z" },
  };
  vi.spyOn(f.host, "buildDownloadAvailable").mockResolvedValue(true);
  vi.spyOn(f.host, "supportsBuildDownloads").mockReturnValue(true);
  const targets = vi.fn(async (includeBuildVersions?: boolean) => [
    includeBuildVersions ? built : { ...target, title: "Notes" },
  ]);
  const service = createPreviewAccessManagement({ ...f.deps, targets });
  const state = await service.state(allowed);
  expect(targets).toHaveBeenCalledWith(true);
  expect(state.buildDownloadsSupported).toBe(true);
  expect(state.targets).toEqual([
    { ...built, available: true, publishedBuild: true, buildDownloads: true },
  ]);
  expect(f.approve).not.toHaveBeenCalled();
});
test.each(["targets", "available", "streamSources"] as const)(
  "withdrawal during %s prevents invitation issuance and outgoing state",
  async (step) => {
    const f = fixture();
    let permitted = true;
    const assertAuthorized = () => {
      if (!permitted) throw new Error("PREVIEW_ACCESS_DENIED");
    };
    if (step === "targets")
      f.deps.targets.mockImplementation(async () => {
        permitted = false;
        return [{ ...target, title: "Notes", sourcePath: "private-path" }];
      });
    if (step === "available")
      f.deps.available.mockImplementation(async () => {
        permitted = false;
        return true;
      });
    if (step === "streamSources")
      f.deps.streamSources.mockImplementation(async () => {
        permitted = false;
        return [{ id: "notes-stream", displayLabel: "Notes", targetRef: "private-path" }];
      });
    await expect(
      f.service.approve(
        { ...target, label: "Phone", streamScope: { sourceId: "notes-stream", grant: "view" } },
        assertAuthorized,
      ),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(f.approve).not.toHaveBeenCalled();
    permitted = true;
    await expect(f.service.state(assertAuthorized)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  },
);
