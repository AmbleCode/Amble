// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import {
  expectBarTouchControls,
  seedDockedSidebarWidth,
} from "../support/helpers/sidebar-footer-overflow";
import { openAccountMenu } from "../support/helpers/quick-access";

// Chromium's pointer bitmasks expose both inputs while the mouse is primary.
// Below 1100pt the Quick Access Bar holds Usage and the account.
test.use({
  viewport: { width: 1000, height: 800 },
  launchOptions: {
    args: [
      "--blink-settings=primaryPointerType=4,availablePointerTypes=6,primaryHoverType=2,availableHoverTypes=3",
    ],
  },
});

test("a touchscreen laptop keeps sidebar actions visible with a fine primary pointer", async ({
  page,
}) => {
  // Seven pointer-sized actions fit in 220px where touch-sized ones would not; the Usage icon is
  // shown while the Usage item is off.
  await seedDockedSidebarWidth(page, 220);
  await gotoAppShell(page);
  expect(
    await page.evaluate(() => ({
      finePrimary: matchMedia("(pointer: fine)").matches,
      touchScreen: matchMedia("(any-pointer: coarse)").matches,
    })),
  ).toEqual({ finePrimary: true, touchScreen: true });
  await expectBarTouchControls(page);
  await expect(page.getByTestId("sidebar-add-project")).toBeInViewport({ ratio: 1 });
  await openAccountMenu(page);
  for (const testID of ["sidebar-settings", "sidebar-help-center"]) {
    await page.getByTestId(testID).scrollIntoViewIfNeeded();
    await expect(page.getByTestId(testID)).toBeInViewport({ ratio: 1 });
  }
});
