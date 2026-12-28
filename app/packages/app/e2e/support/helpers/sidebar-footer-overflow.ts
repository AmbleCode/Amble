// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, type Page } from "@playwright/test";

// Browser layout boxes include floating-point rounding, even for whole-pixel styles.
const GEOMETRY_TOLERANCE = 0.01;

/** Open the app with the docked sidebar at `width`, as if the user had dragged it there. */
export async function seedDockedSidebarWidth(page: Page, width: number): Promise<void> {
  await page.addInitScript((sidebarWidth) => {
    localStorage.setItem("panel-state", JSON.stringify({ version: 17, state: { sidebarWidth } }));
  }, width);
}

/**
 * The lower controls are on screen and large enough for a finger. Usage is the icon on the Quick
 * Access Bar, and its footer row in the docked sidebar, where `usageTestID` names the row. The bar
 * holds the account menu; the signed-out docked sidebar holds Settings and Help in its place.
 */
export async function expectBarTouchControls(
  page: Page,
  usageTestID = "sidebar-usage-icon",
  accountTestIDs: readonly string[] = ["sidebar-account-menu"],
): Promise<void> {
  for (const testID of ["sidebar-hosts-trigger", usageTestID, ...accountTestIDs]) {
    const control = page.getByTestId(testID);
    await expect(control).toBeInViewport({ ratio: 1 });
    const box = (await control.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44 - GEOMETRY_TOLERANCE);
    expect(box.height).toBeGreaterThanOrEqual(44 - GEOMETRY_TOLERANCE);
  }
}
