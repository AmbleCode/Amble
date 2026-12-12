import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Wide windows keep Settings, Help, search, history and import in the account menu of the Quick
 * Access Bar. Compact windows keep them in the sidebar itself, so these helpers cover both.
 */

function visibleTestId(page: Page, testId: string): Locator {
  return page.getByTestId(testId).filter({ visible: true }).first();
}

export async function openAccountMenu(page: Page): Promise<void> {
  await visibleTestId(page, "sidebar-account-menu").click();
  await expect(page.getByTestId("quick-access-account-menu")).toBeVisible();
}

export async function chooseFromAccountMenu(page: Page, testId: string): Promise<void> {
  await openAccountMenu(page);
  // The bar can show the same destination behind the open menu, so look only inside the menu.
  await page
    .getByTestId("quick-access-account-menu")
    .getByTestId(testId)
    .filter({ visible: true })
    .first()
    .click();
}

/** Clicks a destination wherever this window keeps it. */
async function clickSidebarDestination(page: Page, testId: string): Promise<void> {
  const direct = visibleTestId(page, testId);
  const accountMenu = visibleTestId(page, "sidebar-account-menu");
  await expect(direct.or(accountMenu).first()).toBeVisible({ timeout: 30_000 });
  if (await direct.isVisible()) {
    await direct.click();
    return;
  }
  await chooseFromAccountMenu(page, testId);
}

export async function openSidebarSettings(page: Page): Promise<void> {
  await clickSidebarDestination(page, "sidebar-settings");
}

export async function openSidebarSearch(page: Page): Promise<void> {
  await clickSidebarDestination(page, "sidebar-search");
}

export async function openSidebarHistory(page: Page): Promise<void> {
  await clickSidebarDestination(page, "sidebar-sessions");
}

export async function openSidebarHelp(page: Page): Promise<void> {
  await clickSidebarDestination(page, "sidebar-help");
}
