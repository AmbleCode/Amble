import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { closeMobileAgentSidebar, openMobileAgentSidebar } from "../support/helpers/sidebar";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";

function projectRow(page: Page, name: string): Locator {
  return page
    .getByTestId(/^sidebar-project-row-/)
    .filter({ hasText: name })
    .first();
}

function dragCell(page: Page, row: Locator): Locator {
  return page.locator('[data-testid^="sidebar-project-drag-cell-"]').filter({ has: row }).first();
}

async function dragProject(
  page: Page,
  source: Locator,
  target: Locator,
  placement: "center" | "before",
) {
  // A layout change replaces the sidebar rows, so scroll and measure until both rows hold still.
  type Box = NonNullable<Awaited<ReturnType<Locator["boundingBox"]>>>;
  let from!: Box;
  let to!: Box;
  await expect(async () => {
    await source.scrollIntoViewIfNeeded({ timeout: 2_000 });
    await target.scrollIntoViewIfNeeded({ timeout: 2_000 });
    const [sourceBox, targetBox] = [await source.boundingBox(), await target.boundingBox()];
    if (!sourceBox || !targetBox) throw new Error("Project row was not measurable for drag");
    [from, to] = [sourceBox, targetBox];
  }).toPass({ timeout: 10_000 });
  const sourceX = from.x + from.width / 2;
  const sourceY = from.y + Math.min(from.height / 2, 22);
  const targetX = to.x + to.width / 2;
  const targetY = placement === "before" ? to.y + 4 : to.y + to.height / 2;
  await page.mouse.move(sourceX, sourceY);
  await page.mouse.down();
  await page.mouse.move(sourceX + 20, sourceY, { steps: 3 });
  await page.mouse.move(targetX, targetY, { steps: 8 });
  await expect(dragCell(page, target)).toHaveAttribute("data-drop-placement", placement);
  await expect(dragCell(page, target)).toHaveAttribute("data-drop-ready", "true");
  await page.mouse.up();
}

test("project sidebar groups on center hold and ungroups at a visible insertion", async ({
  page,
  withWorkspace,
}, testInfo) => {
  test.setTimeout(180_000);
  const alpha = await withWorkspace({ prefix: "fluid-alpha-" });
  const beta = await withWorkspace({ prefix: "fluid-beta-" });
  const gamma = await withWorkspace({ prefix: "fluid-gamma-" });
  const names = [alpha, beta, gamma].map((workspace) => path.basename(workspace.repoPath));
  await alpha.navigateTo();
  await waitForSidebarHydration(page);
  const originalUrl = page.url();
  const [sourceName, targetName, insertionName] = names;
  if (!sourceName || !targetName || !insertionName) throw new Error("Missing project name");
  const source = projectRow(page, sourceName);
  const target = projectRow(page, targetName);
  const insertion = projectRow(page, insertionName);
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();
  await expect(insertion).toBeVisible();

  await dragProject(page, source, target, "center");
  const groupedMembers = page
    .locator('[data-testid^="sidebar-project-group-members-"]')
    .filter({ has: source })
    .filter({ has: target });
  await expect(groupedMembers).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("sidebar-grouped-desktop.png") });
  await expect(page).toHaveURL(originalUrl);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible({ timeout: 10_000 });
  await openMobileAgentSidebar(page);
  await expect(groupedMembers).toBeVisible({ timeout: 10_000 });
  await groupedMembers.scrollIntoViewIfNeeded();
  await expect(groupedMembers).toBeInViewport({ ratio: 0.5, timeout: 10_000 });
  await page.screenshot({ path: testInfo.outputPath("sidebar-grouped-compact.png") });
  await closeMobileAgentSidebar(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });

  await dragProject(page, source, insertion, "before");
  await expect(groupedMembers).toHaveCount(0);
  await expect(source).toBeVisible();
  await expect(page).toHaveURL(originalUrl);
  await page.reload();
  await waitForSidebarHydration(page);
  await expect(projectRow(page, sourceName)).toBeVisible();
  await expect(
    page
      .locator('[data-testid^="sidebar-project-group-members-"]')
      .filter({ has: projectRow(page, sourceName) }),
  ).toHaveCount(0);
});
