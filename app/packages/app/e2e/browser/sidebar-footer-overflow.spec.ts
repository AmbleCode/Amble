// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import { addProjectFlow } from "../support/helpers/add-project-flow";
import { gotoAppShell } from "../support/helpers/app";
import {
  chooseFooterOverflowAction,
  expectBarTouchControls,
  expectFooterLine,
  expectFooterMenusInsideViewport,
  expectFooterNeverClipped,
  expectFooterOverflowActions,
  openFooterOverflow,
  seedDockedSidebarWidth,
  watchFooterClipping,
} from "../support/helpers/sidebar-footer-overflow";
import { addOfflineHostsAndReload } from "../support/helpers/hosts";
import { openCompactSidebar } from "../support/helpers/usage-sidebar-item";
import { openSidebarHelp } from "../support/helpers/quick-access";

const TOUCH_CONTROL = 44;
const MIN_SIDEBAR_WIDTH = 200;

test.describe("Docked sidebar and Quick Access Bar on a touch screen", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test("a narrow docked sidebar keeps Add project, and the bar keeps the other actions", async ({
    page,
  }) => {
    await seedDockedSidebarWidth(page, MIN_SIDEBAR_WIDTH);
    await gotoAppShell(page);
    await expectBarTouchControls(page);
    await expect(page.getByTestId("sidebar-add-project")).toBeInViewport({ ratio: 1 });

    await test.step("Help opens as a page of the account menu", async () => {
      await openSidebarHelp(page);
      await expect(page.getByRole("menuitem", { name: "What's new" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("quick-access-account-menu")).toBeHidden();
    });

    await test.step("Usage opens from the bar", async () => {
      await page.getByTestId("sidebar-usage-icon").click();
      await expect(page.getByTestId("usage-modal")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("usage-modal")).toBeHidden();
    });

    await test.step("Add project and Settings shortcuts still work", async () => {
      await page.keyboard.press("Control+o");
      await expect(addProjectFlow(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(addProjectFlow(page)).toBeHidden();
      await page.keyboard.press("Control+,");
      await expect(page).toHaveURL(/\/settings\/general$/);
    });
  });
});

test.describe("Sidebar footer in a compact overlay narrower than the footer", () => {
  test.use({ viewport: { width: 220, height: 800 }, hasTouch: true });

  test("the overflow menu reaches the hidden actions", async ({ page }) => {
    await watchFooterClipping(page);
    await gotoAppShell(page);
    await openCompactSidebar(page);
    await expectFooterLine(page, {
      testIDs: [
        "sidebar-settings",
        "sidebar-add-project",
        "sidebar-more",
        "sidebar-footer-overflow",
      ],
      controlSize: TOUCH_CONTROL,
    });
    await expectFooterNeverClipped(page);
    await openFooterOverflow(page);
    await expectFooterOverflowActions(page, ["Usage", "Hosts", "Archived", "Help and support"]);
    await expectFooterMenusInsideViewport(page);
  });
});

test.describe("Sidebar footer on a short, narrow phone", () => {
  // 164pt holds Add project, More and the caret, so Hosts and Settings move behind it.
  test.use({ viewport: { width: 180, height: 360 }, hasTouch: true });

  test("the overflow Hosts page scrolls to its last host and Add host", async ({ page }) => {
    await gotoAppShell(page);
    await addOfflineHostsAndReload(
      page,
      Array.from({ length: 10 }, (_, index) => ({
        serverId: `overflow-host-${index}`,
        label: `Overflow host ${index}`,
      })),
    );
    await openCompactSidebar(page);
    await expectFooterLine(page, {
      testIDs: ["sidebar-add-project", "sidebar-more", "sidebar-footer-overflow"],
      controlSize: TOUCH_CONTROL,
    });
    await openFooterOverflow(page);
    await expectFooterOverflowActions(page, [
      "Usage",
      "Hosts",
      "Archived",
      "Help and support",
      "Settings",
    ]);
    await expectFooterMenusInsideViewport(page);
    await chooseFooterOverflowAction(page, "Hosts");
    await expectFooterMenusInsideViewport(page);
    const addHost = page.getByRole("menuitem", { name: "Add host" });
    await addHost.scrollIntoViewIfNeeded();
    await expect(page.getByRole("menuitem", { name: "Overflow host 9" })).toBeVisible();
    await expect(addHost).toBeInViewport();
    await addHost.click();
    await expect(page.getByText("Add connection", { exact: true })).toBeVisible();
  });
});

test.describe("Sidebar footer menu on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a page replaces the overflow menu instead of covering it", async ({ page }) => {
    await gotoAppShell(page);
    await openCompactSidebar(page);
    await openFooterOverflow(page);
    await chooseFooterOverflowAction(page, "Help and support");
    await expect(page.getByRole("menuitem", { name: "What's new" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Usage" })).toHaveCount(0);
    await expectFooterMenusInsideViewport(page);
  });
});
