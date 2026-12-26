import { expect, test } from "../support/fixtures";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { connectNewWorkspaceDaemonClient } from "../support/helpers/new-workspace";
import { openProjectDirectoryWithHosts } from "../support/helpers/project-grouping";
import { getServerId } from "../support/helpers/server-id";
import { reloadPreservingHostRegistry } from "../support/helpers/hosts";
import { CHAT_PROJECT_VIEW_KEY } from "@/projects/chat-project";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";

test("managed Chats share one header across computers and keep independent workspace navigation", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const host = await startIsolatedHostDaemon("shared-chats-secondary");
  const clients: Awaited<ReturnType<typeof connectNewWorkspaceDaemonClient>>[] = [];
  const projects: { client: (typeof clients)[number]; id: string }[] = [];
  try {
    const primary = await connectNewWorkspaceDaemonClient();
    clients.push(primary);
    const secondary = await connectNewWorkspaceDaemonClient({
      port: host.port,
      ownProjects: false,
    });
    clients.push(secondary);
    const workspaces: NonNullable<
      Awaited<ReturnType<(typeof clients)[number]["createWorkspace"]>>["workspace"]
    >[] = [];
    for (const client of clients) {
      const result = await client.createWorkspace({ source: { kind: "chat" } });
      if (!result.workspace)
        throw new Error(result.error ?? "Chat allocation returned no workspace");
      if (result.workspace.projectId) projects.push({ client, id: result.workspace.projectId });
      workspaces.push(result.workspace);
    }
    await openProjectDirectoryWithHosts(page, {
      primaryLabel: "Main PC",
      hosts: [{ serverId: host.serverId, label: "Test Laptop", port: host.port }],
    });
    const group = page.getByTestId(`sidebar-project-row-${CHAT_PROJECT_VIEW_KEY}`);
    const rows = [getServerId(), host.serverId].map((serverId, index) =>
      page.getByTestId(`sidebar-workspace-row-${serverId}:${workspaces[index].id}`),
    );
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      if (width === 390) await page.getByRole("button", { name: "Open menu", exact: true }).click();
      await expect(group).toHaveCount(1);
      await expect(group).toBeVisible();
      await expect(rows[0]).toBeVisible();
      await expect(rows[1]).toBeVisible();
      await expect(rows[0]).toContainText("Main PC");
      await expect(rows[1]).toContainText("Test Laptop");
      await page.getByTestId("sidebar-project-list").screenshot({
        path: testInfo.outputPath(`shared-chats-${width}.png`),
      });
    }
    await rows[1].click();
    await expect(page).toHaveURL(
      (url) => url.pathname === buildHostWorkspaceRoute(host.serverId, workspaces[1].id),
    );
    await page.setViewportSize({ width: 1280, height: 844 });
    await rows[0].click();
    await expect(page).toHaveURL(
      (url) => url.pathname === buildHostWorkspaceRoute(getServerId(), workspaces[0].id),
    );
    await reloadPreservingHostRegistry(page);
    await expect(group).toHaveCount(1);
    await expect(rows[0]).toBeVisible();
    await expect(rows[1]).toBeVisible();
  } finally {
    try {
      for (const { client, id } of projects) await client.removeProject(id);
    } finally {
      await Promise.allSettled(clients.map((client) => client.close()));
      await host.close();
    }
  }
});
