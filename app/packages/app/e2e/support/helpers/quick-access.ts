import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The Quick Access Bar keeps Settings, Help and import in the account menu, where Help's rows are
 * listed directly. Signed out, the wide sidebar's bottom row has Settings, with Help beside it or
 * behind its caret. Compact windows
 * keep Search in the top row, Settings in the bottom bar and the rest in the More sheet. These
 * helpers cover each.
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
  const more = visibleTestId(page, "sidebar-more");
  const caret = visibleTestId(page, "sidebar-footer-overflow");
  await expect(direct.or(accountMenu).or(more).or(caret).first()).toBeVisible({ timeout: 30_000 });
  if (await direct.isVisible()) {
    await direct.click();
  } else if (await accountMenu.isVisible()) {
    await chooseFromAccountMenu(page, testId);
  } else if (await more.isVisible()) {
    await more.click();
    await direct.click();
  } else {
    await caret.click();
    await direct.click();
  }
}

export async function openSidebarSettings(page: Page): Promise<void> {
  await clickSidebarDestination(page, "sidebar-settings");
}

export async function openSidebarSearch(page: Page): Promise<void> {
  await clickSidebarDestination(page, "sidebar-search");
}

export async function openSidebarHelp(page: Page): Promise<void> {
  const help = visibleTestId(page, "sidebar-help");
  const accountMenu = visibleTestId(page, "sidebar-account-menu");
  const more = visibleTestId(page, "sidebar-more");
  const caret = visibleTestId(page, "sidebar-footer-overflow");
  await expect(help.or(accountMenu).or(more).or(caret).first()).toBeVisible({ timeout: 30_000 });
  // The account menu lists Help's rows itself, so opening it is enough.
  if (!(await help.isVisible()) && (await accountMenu.isVisible())) await openAccountMenu(page);
  else await clickSidebarDestination(page, "sidebar-help");
}
