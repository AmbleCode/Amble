import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { expect, test } from "../support/fixtures";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import { gotoAppShell } from "../support/helpers/app";
import {
  addConnectedHostAndReload,
  reloadPreservingHostRegistry,
  waitForConnectedHost,
} from "../support/helpers/hosts";
import {
  type IsolatedHostDaemon,
  startIsolatedHostDaemon,
} from "../support/helpers/isolated-host-daemon";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import { waitForWorkspaceInReplicaCache } from "../support/helpers/replica-cache-storage";
import { getServerId } from "../support/helpers/server-id";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";

test.describe.configure({ timeout: 240_000 });

async function registerOnPrimary(secondaryPort: number): Promise<() => Promise<void>> {
  const client = await connectDaemonClient<DaemonClient>({
    clientIdPrefix: "second-host-registration",
    port: Number(getE2EDaemonPort()),
  });
  const host = await client.addHost({
    connection: `127.0.0.1:${secondaryPort}`,
    label: "Fleet computer",
  });
  return async () => {
    await client.removeHost(host.registrationId).catch(() => undefined);
    await client.close().catch(() => undefined);
  };
}

test("a computer registered on a connected host is not reached through it", async ({ page }) => {
  const secondaryHost = await startIsolatedHostDaemon("second-host-not-borrowed");
  let secondary: SeededWorkspace | null = null;
  let unregister: (() => Promise<void>) | null = null;
  try {
    secondary = await seedWorkspace({
      repoPrefix: "second-host-unborrowed-",
      title: "Other computer ws",
      port: secondaryHost.port,
    });
    unregister = await registerOnPrimary(secondaryHost.port);
    const secondaryRow = page.getByTestId(
      `sidebar-workspace-row-${secondaryHost.serverId}:${secondary.workspaceId}`,
    );
    await gotoAppShell(page);
    // This computer has no project of its own here, so its sidebar settles on the empty state;
    // the registered computer must not add rows either way.
    await page
      .locator('[data-testid^="sidebar-project-row-"], [data-testid="sidebar-project-empty-state"]')
      .first()
      .waitFor({ state: "visible", timeout: 60_000 });
    await expect(secondaryRow).toHaveCount(0);

    // Its own connection from this device is the only way in.
    await addConnectedHostAndReload(page, {
      serverId: secondaryHost.serverId,
      label: "Second computer",
      port: secondaryHost.port,
    });
    await waitForSidebarHydration(page);
    await expect(secondaryRow).toBeVisible({ timeout: 45_000 });
    await reloadPreservingHostRegistry(page);
    await waitForSidebarHydration(page);
    await expect(secondaryRow).toBeVisible({ timeout: 45_000 });
    const registry = await page.evaluate(() => localStorage.getItem("@paseo:daemon-registry"));
    expect(registry).toContain(secondaryHost.serverId);
    expect(registry).not.toContain('"routed"');
  } finally {
    await secondary?.cleanup().catch(() => undefined);
    await unregister?.().catch(() => undefined);
    await secondaryHost.close().catch(() => undefined);
  }
});

// A saved directory can hold a host's sync checkpoint without the project rows it describes (seen
// on an installed 0.2.2 desktop for two owner LAN computers). The host still runs, so it answers
// the checkpoint with "no changes"; the app must still rebuild that computer's projects.
test("a saved checkpoint without its project rows still lists the host's workspaces", async ({
  page,
}) => {
  const secondaryHost = await startIsolatedHostDaemon("second-host-partial-cache");
  let secondary: SeededWorkspace | null = null;
  try {
    secondary = await seedWorkspace({
      repoPrefix: "second-host-partial-",
      title: "Partial cache ws",
      port: secondaryHost.port,
    });
    const secondaryRow = page.getByTestId(
      `sidebar-workspace-row-${secondaryHost.serverId}:${secondary.workspaceId}`,
    );
    await gotoAppShell(page);
    await addConnectedHostAndReload(page, {
      serverId: secondaryHost.serverId,
      label: "Second computer",
      port: secondaryHost.port,
    });
    await waitForSidebarHydration(page);
    await expect(secondaryRow).toBeVisible({ timeout: 30_000 });
    await waitForWorkspaceInReplicaCache(page, secondary.workspaceId);

    const removed = await page.evaluate(async (serverId) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("paseo-replica-row-store");
        request.addEventListener("success", () => resolve(request.result));
        request.addEventListener("error", () => reject(request.error));
      });
      const rows = await new Promise<Array<Record<string, unknown>>>((resolve, reject) => {
        const request = db.transaction("rows", "readonly").objectStore("rows").getAll();
        request.addEventListener("success", () => resolve(request.result));
        request.addEventListener("error", () => reject(request.error));
      });
      const tx = db.transaction("rows", "readwrite");
      let projects = 0;
      let checkpoints = 0;
      for (const row of rows) {
        if (row.serverId !== serverId) continue;
        if (row.kind === "checkpoint") checkpoints += 1;
        if (row.kind !== "project") continue;
        tx.objectStore("rows").delete([row.serverId, row.kind, row.id] as IDBValidKey);
        projects += 1;
      }
      await new Promise<void>((resolve, reject) => {
        tx.addEventListener("complete", () => resolve());
        tx.addEventListener("error", () => reject(tx.error));
      });
      db.close();
      return { projects, checkpoints };
    }, secondaryHost.serverId);
    expect(removed.projects).toBeGreaterThan(0);
    expect(removed.checkpoints).toBe(1);

    await reloadPreservingHostRegistry(page);
    await waitForConnectedHost(page, {
      serverId: secondaryHost.serverId,
      endpoint: `localhost:${secondaryHost.port}`,
    });
    await expect(secondaryRow).toBeVisible({ timeout: 30_000 });
  } finally {
    await secondary?.cleanup().catch(() => undefined);
    await secondaryHost.close().catch(() => undefined);
  }
});

// Every connected computer lists its own workspaces in the sidebar, on first connection and
// after the app restarts with its saved directory cache.
test("a second connected host's workspaces appear and survive a reload", async ({ page }) => {
  const secondaryHost: IsolatedHostDaemon = await startIsolatedHostDaemon("second-host-workspaces");
  let primary: SeededWorkspace | null = null;
  let secondary: SeededWorkspace | null = null;
  try {
    primary = await seedWorkspace({ repoPrefix: "second-host-primary-", title: "Primary ws" });
    secondary = await seedWorkspace({
      repoPrefix: "second-host-secondary-",
      title: "Secondary ws",
      port: secondaryHost.port,
    });
    const primaryRow = page.getByTestId(
      `sidebar-workspace-row-${getServerId()}:${primary.workspaceId}`,
    );
    const secondaryRow = page.getByTestId(
      `sidebar-workspace-row-${secondaryHost.serverId}:${secondary.workspaceId}`,
    );

    await gotoAppShell(page);
    await addConnectedHostAndReload(page, {
      serverId: secondaryHost.serverId,
      label: "Second computer",
      port: secondaryHost.port,
    });
    await waitForSidebarHydration(page);
    await waitForConnectedHost(page, {
      serverId: secondaryHost.serverId,
      endpoint: `localhost:${secondaryHost.port}`,
    });
    await expect(primaryRow).toBeVisible({ timeout: 30_000 });
    await expect(secondaryRow).toBeVisible({ timeout: 30_000 });

    await reloadPreservingHostRegistry(page);
    await waitForSidebarHydration(page);
    await expect(primaryRow).toBeVisible({ timeout: 30_000 });
    await expect(secondaryRow).toBeVisible({ timeout: 30_000 });

    await waitForWorkspaceInReplicaCache(page, primary.workspaceId);
    await waitForWorkspaceInReplicaCache(page, secondary.workspaceId);

    // Rewrite the saved cache as the previous release wrote it (checkpoint version 2, no
    // directory revision), then restart the app over it.
    const rewritten = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("paseo-replica-row-store");
        request.addEventListener("success", () => resolve(request.result));
        request.addEventListener("error", () => reject(request.error));
      });
      const rows = await new Promise<Array<Record<string, unknown>>>((resolve, reject) => {
        const request = db.transaction("rows", "readonly").objectStore("rows").getAll();
        request.addEventListener("success", () => resolve(request.result));
        request.addEventListener("error", () => reject(request.error));
      });
      const tx = db.transaction("rows", "readwrite");
      let checkpoints = 0;
      for (const row of rows) {
        const next: Record<string, unknown> = { ...row };
        delete next.directoryRevision;
        if (row.kind === "checkpoint" && typeof row.payload === "string") {
          next.payload = row.payload.replace('"version":3', '"version":2');
          checkpoints += 1;
        }
        tx.objectStore("rows").put(next);
      }
      await new Promise<void>((resolve, reject) => {
        tx.addEventListener("complete", () => resolve());
        tx.addEventListener("error", () => reject(tx.error));
      });
      db.close();
      return { checkpoints };
    });
    expect(rewritten.checkpoints).toBe(2);
    await reloadPreservingHostRegistry(page);
    await waitForSidebarHydration(page);
    await expect(primaryRow).toBeVisible({ timeout: 30_000 });
    await expect(secondaryRow).toBeVisible({ timeout: 30_000 });
  } finally {
    await primary?.cleanup().catch(() => undefined);
    await secondary?.cleanup().catch(() => undefined);
    await secondaryHost.close().catch(() => undefined);
  }
});
