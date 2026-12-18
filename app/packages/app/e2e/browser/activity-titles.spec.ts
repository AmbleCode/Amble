import { test, expect } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { parseHostWorkspaceRouteFromPathname } from "../../src/utils/host-routes";

test("Activity preserves prompt titles beyond 60 characters and fits desktop and compact rows", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const prompt =
    "Can we make these horizontal buttons? Currently, there is so much unused space in the Activity rows.";
  const workspace = await seedWorkspace({ repoPrefix: "Activity-titles-" });
  try {
    const agent = await workspace.client.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      modeId: "load-test",
      model: "e2e-fast-stream",
      initialPrompt: prompt,
    });
    await workspace.client.waitForFinish(agent.id, 20_000);
    // Load the app shell first so the host connects and the workspace list hydrates, as the other
    // Activity specs do; a cold deep link can render the scoped list before the project is known.
    await gotoAppShell(page);
    await page.goto(
      `/activity?serverId=${encodeURIComponent(getServerId())}&projectId=${encodeURIComponent(workspace.projectId)}`,
    );
    const row = page.getByTestId("activity-row").filter({ hasText: prompt });
    const title = row.getByTestId("activity-row-title");
    await expect(title).toHaveText(prompt);

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await expect(row.getByText("Review", { exact: true })).toBeVisible();
      await expect(async () => {
        const bounds = await title.boundingBox();
        const rowBounds = await row.boundingBox();
        const reviewBounds = await row.getByText("Review", { exact: true }).boundingBox();
        expect(bounds!.width).toBeGreaterThan(rowBounds!.width / 2);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(rowBounds!.x + rowBounds!.width);
        expect(
          bounds!.x + bounds!.width <= reviewBounds!.x ||
            bounds!.y + bounds!.height <= reviewBounds!.y,
        ).toBe(true);
        expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
          true,
        );
        // Desktop has room for the entire prompt, not just the old stored prefix.
        if (width === 1440) {
          expect(
            await title.evaluate((element) => element.scrollHeight <= element.clientHeight),
          ).toBe(true);
        }
      }).toPass();
      await page.screenshot({ path: testInfo.outputPath(`activity-titles-${width}.png`) });
    }

    await row.click();
    await page.waitForURL(
      (url) => url.pathname.includes("/workspace/") && !url.searchParams.has("open"),
      { waitUntil: "commit" },
    );
    expect(parseHostWorkspaceRouteFromPathname(new URL(page.url()).pathname)).toEqual({
      serverId: getServerId(),
      workspaceId: workspace.workspaceId,
    });
    // Compact chrome names the workspace and exposes tabs through a count
    // trigger. The active conversation is verified by its actual transcript.
    await expect(page.getByTestId("workspace-header-title")).toBeVisible();
    await expect(page.getByTestId("agent-chat-scroll")).toContainText(prompt);
    await page.getByTestId("workspace-tab-switcher-trigger").click();
    // Only the sheet's row: until the sheet mounts, the same text matches the chat behind it.
    const tab = page
      .getByRole("slider", { name: "Bottom Sheet", exact: true })
      .getByText(prompt, { exact: true });
    await expect(tab).toBeVisible();
    await tab.click();
    await expect(page.getByTestId("agent-chat-scroll")).toContainText(prompt);
  } finally {
    await workspace.cleanup();
  }
});
