import type { Locator } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { openWorkspaceContextMenu } from "../support/helpers/sidebar";
import { getServerId } from "../support/helpers/server-id";

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Workspace is not visible");
  return box;
}

async function expectHeaderFits(pane: Locator) {
  // A narrow pane uses the compact header, which has its own row.
  const header = pane
    .getByTestId("screen-header-drag-row")
    .or(pane.getByTestId("compact-header-row"))
    .filter({ visible: true })
    .first();
  const row = await bounds(header);
  const buttons = await header.getByRole("button").filter({ visible: true }).all();
  let rightEdge = row.x;
  for (const button of buttons) {
    const box = await bounds(button);
    expect(box.x).toBeGreaterThanOrEqual(row.x);
    expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width);
    rightEdge = Math.max(rightEdge, box.x + box.width);
  }
  expect(row.x + row.width - rightEdge).toBeLessThanOrEqual(24);
}

async function expectInsideHeading(button: Locator, heading: Locator) {
  const box = await bounds(button);
  const row = await bounds(heading);
  expect(box.x).toBeGreaterThanOrEqual(row.x);
  expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width);
  expect(box.y).toBeGreaterThanOrEqual(row.y);
  expect(box.y + box.height).toBeLessThanOrEqual(row.y + row.height);
}

test("beside workspaces resize, retain drafts and keep their header actions reachable", async ({
  page,
  withWorkspace,
}, testInfo) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const primary = await withWorkspace({ prefix: "beside-primary-long-project-name-" });
  const secondary = await withWorkspace({ prefix: "beside-secondary-long-project-name-" });
  await primary.navigateTo();
  const serverId = getServerId();
  const first = page.getByTestId(`workspace-deck-entry-${serverId}:${primary.workspaceId}`);
  const second = page.getByTestId(`workspace-deck-entry-${serverId}:${secondary.workspaceId}`);
  const firstDraft = first.getByRole("textbox", { name: "Message agent..." });
  const secondDraft = second.getByRole("textbox", { name: "Message agent..." });
  await first.getByTestId("workspace-new-tab-agent").click();
  await firstDraft.fill("Keep my primary draft while I resize");
  await openWorkspaceContextMenu(page, secondary.workspaceId);
  await page.getByText("Open beside on right", { exact: true }).click();
  await second.getByTestId("workspace-new-tab-agent").click();
  await secondDraft.fill("Keep my beside draft too");
  const firstHeading = page.getByTestId(
    `workspace-pair-heading-${serverId}:${primary.workspaceId}`,
  );
  const secondHeading = page.getByTestId(
    `workspace-pair-heading-${serverId}:${secondary.workspaceId}`,
  );
  await firstHeading.getByRole("button").first().click();
  await expect(firstHeading.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
  await secondHeading.getByRole("button").first().focus();
  await page.keyboard.press("Enter");
  await expect(secondHeading.getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
  const closeBeside = secondHeading.getByRole("button", { name: "Close workspace beside" });
  await expect(first.getByTestId("workspace-close-beside")).toHaveCount(0);
  await expect(closeBeside).toBeVisible();
  await expect(closeBeside).toHaveAttribute("data-testid", "workspace-close-beside");
  await expectInsideHeading(closeBeside, secondHeading);
  const divider = page.getByRole("separator", { name: "Resize workspaces" });
  await expect(divider).toBeVisible();
  await expect
    .poll(async () => Math.abs((await bounds(first)).width - (await bounds(second)).width))
    .toBeLessThan(2);
  const start = await bounds(divider);
  await page.mouse.move(start.x + start.width / 2, start.y + 180);
  await page.mouse.down();
  await page.mouse.move(start.x + 170, start.y + 180, { steps: 12 });
  await page.mouse.up();
  const firstWidth = (await bounds(first)).width;
  expect(firstWidth).toBeGreaterThan((await bounds(second)).width + 250);
  await expect(firstDraft).toHaveValue("Keep my primary draft while I resize");
  await expect(secondDraft).toHaveValue("Keep my beside draft too");
  await expect(first.getByTestId("workspace-header-menu-trigger")).toBeInViewport({ ratio: 1 });
  await expect(second.getByTestId("workspace-header-menu-trigger")).toBeInViewport({ ratio: 1 });
  // A narrowed beside pane must keep its close action.
  await expect(closeBeside).toBeInViewport({ ratio: 1 });
  await expectHeaderFits(first);
  await expectHeaderFits(second);
  await first.getByTestId("workspace-header-menu-trigger").click();
  // The header menu still opens from a resized pane.
  await expect(page.getByTestId("workspace-header-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: testInfo.outputPath("beside-resized-dark.png") });

  await divider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await bounds(first)).width).toBeLessThan(firstWidth - 40);
  await page.keyboard.press("End");
  await expect.poll(async () => (await bounds(second)).width).toBeCloseTo(340, 0);
  await expect(second.getByTestId("workspace-header-menu-trigger")).toBeInViewport({ ratio: 1 });
  await expect(closeBeside).toBeInViewport({ ratio: 1 });
  await expectHeaderFits(second);
  const titleBounds = await bounds(secondHeading.getByRole("button").first());
  const dragBounds = await bounds(secondHeading.getByTestId("workspace-pair-drag-space"));
  expect(dragBounds.width).toBeGreaterThanOrEqual(48);
  expect(titleBounds.x + titleBounds.width).toBeLessThanOrEqual(dragBounds.x);
  await page.screenshot({ path: testInfo.outputPath("beside-minimum-pane.png") });
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => Math.abs((await bounds(first)).width - (await bounds(second)).width))
    .toBeLessThan(2);
  await page.keyboard.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "45");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(divider).toBeHidden();
  await expect(second).toBeHidden();
  await expect(firstDraft).toHaveValue("Keep my primary draft while I resize");
  await page.screenshot({ path: testInfo.outputPath("beside-compact.png") });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect(divider).toHaveAttribute("aria-valuenow", "45");
  await expect(secondDraft).toHaveValue("Keep my beside draft too");
  await closeBeside.focus();
  await page.keyboard.press("Enter");
  await expect(second).toBeHidden();
  await expect(page.getByTestId("workspace-close-beside")).toHaveCount(0);
  await openWorkspaceContextMenu(page, secondary.workspaceId);
  await page.getByText("Open beside on left", { exact: true }).click();
  await expect(divider).toHaveAttribute("aria-valuenow", "45");
  expect((await bounds(second)).x).toBeLessThan((await bounds(first)).x);
  await expect(firstDraft).toHaveValue("Keep my primary draft while I resize");
  await expect(secondDraft).toHaveValue("Keep my beside draft too");
  await expectHeaderFits(second);
  await expectInsideHeading(closeBeside, secondHeading);
  await page.screenshot({ path: testInfo.outputPath("beside-on-left.png") });
  await page.reload();
  await expect(divider).toHaveAttribute("aria-valuenow", "45", { timeout: 30_000 });
  await expect(firstDraft).toHaveValue("Keep my primary draft while I resize");
  await expect(secondDraft).toHaveValue("Keep my beside draft too");
  // Focus mode hides the toolbar; its tab row retains the same close action.
  await secondDraft.click();
  await closeBeside.focus();
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${modifier}+Shift+F`);
  await expect(second.getByTestId("screen-header-drag-row")).toBeHidden();
  await expect(closeBeside).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("beside-close-focus-mode.png") });
  await closeBeside.click();
  await expect(second).toBeHidden();
  await expect(page.getByTestId("workspace-close-beside")).toHaveCount(0);
  await expect(firstDraft).toHaveValue("Keep my primary draft while I resize");
});

test("dragging a sidebar workspace onto the deck edge opens it beside", async ({
  page,
  withWorkspace,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const primary = await withWorkspace({ prefix: "beside-drag-primary-" });
  const secondary = await withWorkspace({ prefix: "beside-drag-secondary-" });
  await primary.navigateTo();
  const serverId = getServerId();
  const first = page.getByTestId(`workspace-deck-entry-${serverId}:${primary.workspaceId}`);
  const row = page.getByTestId(`sidebar-workspace-row-${serverId}:${secondary.workspaceId}`);
  await expect(first).toBeVisible();

  // The row body is a native HTML5 drag source; the deck accepts it on its outer 28%.
  const deck = await bounds(first);
  await row.dragTo(first, {
    targetPosition: { x: deck.width - 20, y: deck.height / 2 },
  });

  await expect(
    page.getByTestId(`workspace-pair-heading-${serverId}:${secondary.workspaceId}`),
  ).toBeVisible();
  await expect(
    page.getByTestId(`workspace-pair-heading-${serverId}:${primary.workspaceId}`),
  ).toBeVisible();
  const second = page.getByTestId(`workspace-deck-entry-${serverId}:${secondary.workspaceId}`);
  expect((await bounds(second)).x).toBeGreaterThan((await bounds(first)).x);
});

test("a wide browser that cannot hover keeps whole-row reorder and opens beside from the menu", async ({
  page,
  withWorkspace,
}) => {
  test.setTimeout(120_000);
  // A tablet browser: wide web layout, no hovering pointer.
  await page.addInitScript(() => {
    const native = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const list = native(query);
      if (query === "(hover: hover) and (pointer: fine)") {
        Object.defineProperty(list, "matches", { get: () => false });
      }
      return list;
    };
  });
  await page.setViewportSize({ width: 1600, height: 1000 });
  const primary = await withWorkspace({ prefix: "beside-touch-primary-" });
  const secondary = await withWorkspace({ prefix: "beside-touch-secondary-" });
  await primary.navigateTo();
  const serverId = getServerId();
  const row = page.getByTestId(`sidebar-workspace-row-${serverId}:${secondary.workspaceId}`);
  await expect(row).toBeVisible();
  await expect(page.getByTestId("sidebar-workspace-reorder-handle")).toHaveCount(0);
  await expect(row.locator('xpath=ancestor-or-self::*[@draggable="true"]')).toHaveCount(0);

  await row.click({ button: "right" });
  await page.getByText("Open beside on right", { exact: true }).click();
  await expect(
    page.getByTestId(`workspace-pair-heading-${serverId}:${secondary.workspaceId}`),
  ).toBeVisible();
});
