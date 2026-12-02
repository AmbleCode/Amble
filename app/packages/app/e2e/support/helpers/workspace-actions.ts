import { expect, type Page } from "@playwright/test";

/**
 * Runs a workspace action from the surface that owns it. The command palette used
 * to list these actions; it searches content only now, so each action is driven
 * from its pane menu or its keyboard binding instead.
 *
 * "Move tab right" has no menu and its binding is mac-only, so this spec-local
 * helper presses the mac chord; callers that need it must use a mac user agent.
 */
export async function runWorkspaceAction(page: Page, title: string): Promise<void> {
  switch (title) {
    case "Split pane right":
    case "Split pane down":
      await runSplitPaneAction(page, title === "Split pane right" ? "right" : "down");
      return;
    case "New agent":
      await runNewTabMenuItem(page, "workspace-new-tab-menu-agent");
      return;
    case "New terminal":
      await runNewTabMenuItem(page, "workspace-new-tab-menu-terminal");
      return;
    case "Move tab right":
      await page.keyboard.press("Meta+Alt+Shift+ArrowRight");
      return;
    default:
      throw new Error(`runWorkspaceAction has no workspace UI path for "${title}"`);
  }
}

async function runSplitPaneAction(page: Page, direction: "right" | "down"): Promise<void> {
  const trigger = page.getByTestId("workspace-split-pane-menu").filter({ visible: true }).first();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();
  const item = page
    .getByTestId(direction === "right" ? "workspace-split-pane-right" : "workspace-split-pane-down")
    .filter({ visible: true })
    .first();
  await expect(item).toBeVisible({ timeout: 10_000 });
  await item.click();
}

async function runNewTabMenuItem(page: Page, testId: string): Promise<void> {
  const trigger = page.getByTestId("workspace-new-tab-button").filter({ visible: true }).first();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();
  const item = page.getByTestId(testId).filter({ visible: true }).first();
  await expect(item).toBeVisible({ timeout: 10_000 });
  await item.click();
}
