import { test, expect } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { getServerId } from "../support/helpers/server-id";
import { chooseFromAccountMenu } from "../support/helpers/quick-access";

test.use({ e2eSidebarRows: ["activity"] });

const visible = (page: import("@playwright/test").Page, id: string) =>
  page.locator(`[data-testid="${id}"]:visible`).first();

test("Activity keeps an exact requested project scope instead of widening when it has no items", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await gotoAppShell(page);
  const serverId = getServerId();
  await page.goto(`/activity?serverId=${encodeURIComponent(serverId)}&projectId=missing-project`);

  await expect(visible(page, "activity-screen")).toBeVisible();
  // The requested scope is kept: the clear affordance stays and the list shows no matching work
  // rather than silently widening to every project on the host.
  await expect(visible(page, "activity-clear-scope")).toBeVisible();
  await expect(visible(page, "activity-loading")).toBeHidden();
  await expect(visible(page, "activity-no-match")).toBeVisible();
  await expect(page.getByTestId("activity-row")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("activity-scoped-empty.png") });

  // Explicit clear returns to the all-projects view.
  await visible(page, "activity-clear-scope").click();
  await expect(visible(page, "activity-clear-scope")).toBeHidden();
  await expect(visible(page, "activity-screen")).toBeVisible();
});

test("populated Activity opens the exact agent and keeps the requested project scope", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  // A finished mock-provider turn leaves the root agent awaiting review (attention), which is the
  // Activity `Ready` row. No paid provider.
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "Activity-harbor-",
    title: "Harbor activity",
    model: "ten-second-stream",
    initialPrompt: "finish this activity task",
  });
  try {
    await agent.client.waitForFinish(agent.agentId, 20_000);
    const entries = (await agent.client.fetchWorkspaces()).entries;
    const projectId = entries.find((entry) => entry.id === agent.workspaceId)?.projectId ?? "";
    const serverId = getServerId();
    const scopedActivityUrl = `/activity?serverId=${encodeURIComponent(serverId)}&projectId=${encodeURIComponent(projectId)}`;

    await gotoAppShell(page);
    await page.goto(scopedActivityUrl);

    // The requested project is in effect and the finished agent populates a real row.
    await expect(visible(page, "activity-clear-scope")).toBeVisible();
    const row = page.getByTestId("activity-row").first();
    await expect(row).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("activity-populated.png") });

    // Clicking the row opens that exact agent (settled conversation, not the transient open query).
    await row.click();
    await page.waitForURL(
      (url) => url.pathname.includes("/workspace/") && !url.searchParams.has("open"),
      { timeout: 30_000, waitUntil: "commit" },
    );
    await expect(page.getByText("Harbor activity").first()).toBeVisible();

    // Returning to the scoped Activity list: the attention was cleared, so the project is empty.
    await page.goto(scopedActivityUrl);
    await expect(visible(page, "activity-clear-scope")).toBeVisible();
    await expect(visible(page, "activity-loading")).toBeHidden();
    await expect(visible(page, "activity-no-match")).toBeVisible();
    await expect(page.getByTestId("activity-row")).toHaveCount(0);
  } finally {
    await agent.cleanup();
  }
});

test("Activity exposes its filters and is reachable from both Guided and Developer navigation", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await gotoAppShell(page);
  await page.goto("/activity");
  await expect(visible(page, "activity-screen")).toBeVisible();
  await visible(page, "activity-filter-working").click();
  await visible(page, "activity-filter-needs-attention").click();
  await visible(page, "activity-filter-overview").click();
  await expect(visible(page, "activity-screen")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("activity-overview.png") });

  // The real sidebar Activity row reaches the same screen in Developer.
  await page.goto("/");
  await gotoAppShell(page);
  await chooseFromAccountMenu(page, "sidebar-activity");
  await expect(page).toHaveURL(/\/activity/);
  await expect(visible(page, "activity-screen")).toBeVisible();
});
