import { expect, test, vi } from "vitest";
import { createRemotePreviewSharing } from "./owner-sharing";

test("the sheet reads one selected-host snapshot and sends its exact explicit grant", async () => {
  const state = {
    targets: [],
    devices: [],
    selections: [{ workspaceId: "remote", scriptName: "dev" }],
    streamSources: [{ id: "screen" }],
    remotePreview: true,
  };
  const client = {
    getPreviewAccessState: vi.fn().mockResolvedValue(state),
    approvePreviewAccess: vi.fn().mockResolvedValue({ code: "code", offer: {} }),
  };
  const sharing = createRemotePreviewSharing(client);
  await expect(sharing.hostState()).resolves.toBe(state);
  await expect(sharing.viewerApps?.()).resolves.toEqual({ selections: state.selections });
  await expect(sharing.streamSources?.()).resolves.toEqual(state.streamSources);
  expect(client.getPreviewAccessState).toHaveBeenCalledOnce();
  const grant = {
    workspaceId: "remote",
    scriptName: "dev",
    label: "Viewer",
    streamScope: { sourceId: "screen", grant: "control" as const },
  };
  await sharing.approve(grant);
  expect(client.approvePreviewAccess).toHaveBeenCalledExactlyOnceWith(grant);
});
