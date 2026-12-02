import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { getServerId } from "../support/helpers/server-id";
import { openMobileAgentSidebar } from "../support/helpers/sidebar";

const gracePeriod = 5 * 60_000;

async function openWorkspaceContextMenu(page: Page, workspaceId: string): Promise<void> {
  const workspaceKey = `${getServerId()}:${workspaceId}`;
  const row = page.getByTestId(`sidebar-workspace-row-${workspaceKey}`);
  await expect(row).toBeVisible();
  const bounds = await row.boundingBox();
  if (!bounds) throw new Error("Could not measure workspace row");
  const x = bounds.x + Math.min(60, bounds.width / 2);
  const y = bounds.y + bounds.height / 2;
  await page.mouse.click(x, y, { button: "right" });
  const menu = page.getByTestId(`sidebar-workspace-context-menu-${workspaceKey}`);
  await expect(menu).toBeVisible();
  // The menu mounts offscreen for measurement before it settles at the pointer.
  await expect
    .poll(async () => {
      const positioned = await menu.boundingBox();
      return positioned
        ? Math.max(Math.abs(positioned.x - x), Math.abs(positioned.y - y - 4))
        : Infinity;
    })
    .toBeLessThanOrEqual(2);
}

function effectiveOpacity(item: Element): number {
  let opacity = 1;
  let element: Element | null = item;
  while (element) {
    opacity *= Number.parseFloat(getComputedStyle(element).opacity);
    element = element.parentElement;
  }
  return opacity;
}

test.describe("Sidebar close finished chats", () => {
  test("archives the workspace's finished chats from the context menu", async ({ page }) => {
    const seeded = await seedMockAgentWorkspace({
      repoPrefix: "close-finished-chats-",
      title: "Finished chat",
    });

    try {
      await seeded.client.waitForAgentUpsert(
        seeded.agentId,
        (snapshot) => snapshot.status === "idle",
        15_000,
      );

      await page.clock.setFixedTime(Date.now() + gracePeriod + 5_000);
      await gotoAppShell(page);
      await openWorkspaceContextMenu(page, seeded.workspaceId);

      const workspaceKey = `${getServerId()}:${seeded.workspaceId}`;
      const closeItem = page.getByTestId(
        `sidebar-workspace-menu-close-finished-chats-${workspaceKey}`,
      );
      await expect(closeItem).toBeVisible({ timeout: 30_000 });
      await closeItem.click();

      await expect
        .poll(
          async () =>
            (await seeded.client.fetchAgent({ agentId: seeded.agentId }))?.agent.archivedAt,
          { timeout: 15_000 },
        )
        .toBeTruthy();
    } finally {
      await seeded.cleanup();
    }
  });

  for (const width of [1280, 390]) {
    test(`keeps a recently idle chat until the grace period expires at ${width}px`, async ({
      page,
    }, testInfo) => {
      const seeded = await seedMockAgentWorkspace({
        repoPrefix: "finished-chats-grace-",
        title: "Chat waiting before continuing",
      });
      try {
        await seeded.client.waitForAgentUpsert(
          seeded.agentId,
          (snapshot) => snapshot.status === "idle",
        );
        await page.setViewportSize({ width, height: 900 });
        await page.clock.install({ time: Date.now() });
        await gotoAppShell(page);
        const workspaceKey = `${getServerId()}:${seeded.workspaceId}`;
        if (width < 500) await openMobileAgentSidebar(page);
        const openMenu = async () => {
          if (width < 500) {
            await page
              .getByTestId(`sidebar-workspace-row-${workspaceKey}`)
              .click({ button: "right" });
          } else await openWorkspaceContextMenu(page, seeded.workspaceId);
        };
        const closeItem = page.getByTestId(
          `sidebar-workspace-menu-close-finished-chats-${workspaceKey}`,
        );
        await openMenu();
        await expect(closeItem).toHaveCount(0);
        expect(
          (await seeded.client.fetchAgent({ agentId: seeded.agentId }))?.agent.archivedAt,
        ).toBeFalsy();
        // Keep the menu open so expiry must update its count without navigation or store activity.
        await page.clock.fastForward(gracePeriod + 5_000);
        await expect(closeItem).toHaveText("Close finished chat (1)");
        await expect.poll(() => closeItem.evaluate(effectiveOpacity)).toBe(1);
        await page.screenshot({ path: testInfo.outputPath("finished-chats-grace-expired.png") });
        await closeItem.click();
        await expect
          .poll(
            async () =>
              (await seeded.client.fetchAgent({ agentId: seeded.agentId }))?.agent.archivedAt,
          )
          .toBeTruthy();
      } finally {
        await seeded.cleanup();
      }
    });

    test(`keeps an idle chat and its attached running nested subagent at ${width}px`, async ({
      page,
    }, testInfo) => {
      const seeded = await seedMockAgentWorkspace({
        repoPrefix: "keep-running-subagents-",
        title: "Finished chat",
      });
      try {
        await page.setViewportSize({ width, height: 900 });
        const parent = await seeded.client.createAgent({
          provider: "mock",
          cwd: seeded.cwd,
          workspaceId: seeded.workspaceId,
          title: "Idle parent with a running attached child",
        });
        const child = await seeded.client.createAgent({
          provider: "mock",
          cwd: seeded.cwd,
          workspaceId: seeded.workspaceId,
          title: "Idle child",
          labels: { "paseo.parent-agent-id": parent.id },
        });
        const running = await seeded.client.createAgent({
          provider: "mock",
          cwd: seeded.cwd,
          workspaceId: seeded.workspaceId,
          title: "Running nested child",
          model: "five-minute-stream",
          initialPrompt: "Keep working during finished-chat cleanup",
          labels: { "paseo.parent-agent-id": child.id },
        });
        await seeded.client.waitForAgentUpsert(
          running.id,
          (snapshot) => snapshot.status === "running",
        );
        await page.clock.setFixedTime(Date.now() + gracePeriod + 5_000);
        await gotoAppShell(page);
        const workspaceKey = `${getServerId()}:${seeded.workspaceId}`;
        if (width < 500) await openMobileAgentSidebar(page);
        const openMenu = async () => {
          if (width < 500) {
            await page
              .getByTestId(`sidebar-workspace-row-${workspaceKey}`)
              .click({ button: "right" });
          } else await openWorkspaceContextMenu(page, seeded.workspaceId);
        };
        await openMenu();
        const closeItem = page.getByTestId(
          `sidebar-workspace-menu-close-finished-chats-${workspaceKey}`,
        );
        await expect(closeItem).toHaveText("Close finished chat (1)");
        // Capture the settled menu, including compact portals with animated ancestors.
        await expect.poll(() => closeItem.evaluate(effectiveOpacity)).toBe(1);
        if (width < 500) await closeItem.click({ trial: true });
        await page.screenshot({ path: testInfo.outputPath("finished-chats-protected-parent.png") });
        await closeItem.click();
        await expect
          .poll(
            async () =>
              (await seeded.client.fetchAgent({ agentId: seeded.agentId }))?.agent.archivedAt,
          )
          .toBeTruthy();
        expect(
          (await seeded.client.fetchAgent({ agentId: parent.id }))?.agent.archivedAt,
        ).toBeFalsy();
        expect(
          (await seeded.client.fetchAgent({ agentId: child.id }))?.agent.archivedAt,
        ).toBeFalsy();
        const active = (await seeded.client.fetchAgents({ scope: "active" })).entries;
        expect(active.find(({ agent }) => agent.id === running.id)?.agent.status).toBe("running");
        await openMenu();
        await expect(closeItem).toHaveCount(0);
      } finally {
        await seeded.cleanup();
      }
    });
  }
});
