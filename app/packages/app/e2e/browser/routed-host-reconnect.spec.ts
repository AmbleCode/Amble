import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { connectDaemonClient } from "../support/helpers/daemon-client-loader";
import { addConnectedHostAndReload } from "../support/helpers/hosts";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { seedWorkspace } from "../support/helpers/seed-client";

// A device reaches a computer only through its own pairing, never through another computer.
test("a computer registered on another is not reachable through it", async ({ page }) => {
  test.setTimeout(120_000);
  const gateway = await startIsolatedHostDaemon("route-gateway");
  try {
    const child = await startIsolatedHostDaemon("route-child");
    try {
      const gatewayClient = await connectDaemonClient<DaemonClient>({
        port: gateway.port,
        clientIdPrefix: "route-setup",
      });
      const childWorkspace = await seedWorkspace({ repoPrefix: "route-child-", port: child.port });
      const gatewayWorkspace = await seedWorkspace({
        repoPrefix: "route-own-",
        port: gateway.port,
      });
      try {
        await gatewayClient.addHost({
          connection: `127.0.0.1:${child.port}`,
          label: "Registered child",
        });
        await expect
          .poll(async () => (await gatewayClient.listHosts()).hosts[0]?.status)
          .toBe("online");

        await gotoAppShell(page);
        await addConnectedHostAndReload(page, {
          serverId: gateway.serverId,
          label: "Route gateway",
          port: gateway.port,
        });
        // The gateway's own project shows that its lists have arrived.
        await expect(
          page.getByRole("group", { name: gatewayWorkspace.projectDisplayName }),
        ).toBeVisible({ timeout: 30_000 });

        await page.getByTestId("sidebar-hosts-trigger").click();
        await expect(page.getByTestId(`sidebar-host-row-${gateway.serverId}`)).toBeVisible();
        await expect(page.getByTestId(`sidebar-host-row-${child.serverId}`)).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(
          page.getByRole("group", { name: childWorkspace.projectDisplayName }),
        ).toHaveCount(0);
      } finally {
        await gatewayWorkspace.cleanup();
        await childWorkspace.cleanup();
        await gatewayClient.close();
      }
    } finally {
      await child.close();
    }
  } finally {
    await gateway.close();
  }
});
