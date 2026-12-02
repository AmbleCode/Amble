import express from "express";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";
import { createViewerAppControl } from "./viewer-app-control.js";
import { createPreviewOwnerRoutes } from "./owner-routes.js";

test("trusted owner selection validates exact input, persists choices and rejects stale writes without inviting", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-viewer-routes-"));
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => null,
    launch: async () => {},
    isConfiguredService: async () => true,
  });
  const target = { workspaceId: "w", scriptName: "web", title: "Web app" };
  const targets = async () => [target];
  const control = createViewerAppControl({ host, targets, available: async () => true });
  const approve = vi.spyOn(host.access, "approve");
  const app = express();
  // The production local-IPC gate is separately exercised in lan-owner-gate.test.ts.
  app.use(express.json({ limit: "64kb" }));
  app.use(
    createPreviewOwnerRoutes({
      host,
      targets,
      viewerApps: control,
      available: async () => false,
      offer: () => ({}),
    }),
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture address");
  const url = `http://127.0.0.1:${address.port}/viewer-apps`;
  const select = (body: unknown) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  try {
    const catalogUrl = url.replace("/viewer-apps", "/");
    const ordinary = await (await fetch(`${catalogUrl}?includeBuildDownloads=true`)).json();
    expect(ordinary.targets[0]).not.toHaveProperty("available");
    expect(
      (
        await (
          await fetch(`${catalogUrl}?includeBuildDownloads=true&includeBuildVersions=true`)
        ).json()
      ).targets[0],
    ).toMatchObject({ ...target, available: false });
    expect(await (await fetch(url)).json()).toEqual({ selections: [] });
    const input = { workspaceId: "w", scriptName: "web", expectedScriptName: null };
    for (const invalid of [
      { ...input, authority: "owner" },
      { workspaceId: "w", scriptName: "web" },
      { ...input, scriptName: "missing" },
      { ...input, workspaceId: "other" },
    ]) {
      expect((await select(invalid)).status).toBe(403);
    }
    expect(host.viewerApps.list()).toEqual([]);
    expect(await (await select(input)).json()).toEqual({ changed: true, viewers: 0 });
    expect(await (await fetch(url)).json()).toEqual({
      selections: [{ workspaceId: "w", scriptName: "web" }],
    });
    expect((await select(input)).status).toBe(403);
    expect(await (await select({ ...input, expectedScriptName: "web" })).json()).toEqual({
      changed: false,
      viewers: 0,
    });
    expect(approve).not.toHaveBeenCalled();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await host.close();
    closeTestSnapshots();
    await rm(home, { recursive: true, force: true });
  }
});
