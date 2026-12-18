import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import { expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";
import { DaemonClient } from "../../../server/test-utils/daemon-client.js";

// A real daemon, because the fault this covers was in bootstrap: the control was built and
// never handed to the connection server, so Share app told people to update a current computer.
test("a current host serves the viewers' app choice and keeps its access check", async () => {
  const ctx = await createDaemonTestContext({ pluginsEnabled: false, mcpEnabled: false });
  const directory = await mkdtemp(path.join(tmpdir(), "amble-viewer-app-"));
  const connect = (sessionPermissions: DaemonPermission[]) =>
    new DaemonClient({ url: `ws://127.0.0.1:${ctx.daemon.port}/ws`, sessionPermissions });
  const reader = connect(["daemon.read"]);
  // Full work on the project, but no say over who sees it.
  const worker = connect(["workspace.read", "workspace.write"]);
  const sharer = connect(["workspace.read", "workspace.write", "access.manage"]);
  try {
    const opened = await ctx.client.openProject(directory);
    const workspaceId = opened.workspace!.id;
    const features = ctx.client.getLastServerInfoMessage()?.features;
    expect(features?.viewerAppSelection).toBe(true);
    expect(features?.viewerAppBuildVersions).toBe(true);
    // Shared Content is composed with the same host; no add-on runs here, so it offers nothing.
    expect(features?.sharedContent).toBe(true);
    await expect(ctx.client.getPreviewSharedContent(workspaceId)).resolves.toEqual([]);
    await expect(ctx.client.viewerApp({ workspaceId, operation: "get" })).resolves.toMatchObject({
      workspaceId,
      targets: [],
      selected: null,
    });

    await reader.connect();
    await expect(reader.viewerApp({ workspaceId, operation: "get" })).rejects.toThrow();
    await worker.connect();
    await expect(worker.viewerApp({ workspaceId, operation: "get" })).rejects.toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    await expect(
      worker.viewerApp({
        workspaceId,
        operation: "select",
        scriptName: "web",
        expectedScriptName: null,
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    await sharer.connect();
    await expect(sharer.viewerApp({ workspaceId, operation: "get" })).resolves.toMatchObject({
      workspaceId,
    });
  } finally {
    await sharer.close();
    await worker.close();
    await reader.close();
    await ctx.cleanup();
    await rm(directory, { recursive: true, force: true });
  }
});
