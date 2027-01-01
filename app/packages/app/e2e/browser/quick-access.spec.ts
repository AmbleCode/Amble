import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { addOfflineHostAndReload } from "../support/helpers/hosts";
import { installLocalDesktopHost } from "../support/helpers/local-desktop-host";
import { openAccountMenu } from "../support/helpers/quick-access";
import { seedWorkspace } from "../support/helpers/seed-client";
import {
  BAR_LOWER_CONTROLS,
  BAR_UPPER_CONTROLS,
  FRESH_INSTALL_ROWS,
  footerScreenshot,
  seedSidebarNavPreferences,
} from "../support/helpers/sidebar-nav-settings";
import { installUsageReportsFixture } from "../support/helpers/usage-reports";
import { claudeAndCodexReports } from "../support/helpers/usage-sidebar-item";
import { workspaceRow } from "../support/helpers/workspace-archive-undo";

const BAR_CONTROLS = [...BAR_UPPER_CONTROLS, ...BAR_LOWER_CONTROLS];

// The icon bar shows below 1100pt; from 1100pt the sidebar lists its destinations (combined-sidebar.spec.ts).
test.use({ viewport: { width: 1000, height: 900 } });

async function openSeededWorkspace(page: Page, title: string) {
  const seeded = await seedWorkspace({ repoPrefix: "demo-storefront-", title });
  await gotoAppShell(page);
  await workspaceRow(page, seeded.workspaceId).click();
  await expect(page).toHaveURL(/\/workspace\//);
  return seeded;
}

test("Home and New Chat open the same flow", async ({ page }) => {
  const seeded = await openSeededWorkspace(page, "Fix the login redirect");
  try {
    const workspaceUrl = page.url();
    await page.getByTestId("sidebar-global-new-workspace").hover();
    await expect(page.getByText("Ctrl+N", { exact: true }).locator("visible=true")).toBeVisible();
    await page.getByTestId("sidebar-global-new-workspace").click();
    await expect(page).toHaveURL(/\/new/);
    const newChatUrl = page.url();

    await page.goto(workspaceUrl);
    // The new chat takes its project from the open chat, so wait for it to load again.
    await expect(workspaceRow(page, seeded.workspaceId)).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("quick-access-home").click();
    await expect(page).toHaveURL(newChatUrl);
    await expect(page.getByTestId("quick-access-home")).toHaveAttribute("aria-current", "page");
    // Home is the bar's only way there; New stays in the project sidebar.
    await expect(
      page.getByTestId("quick-access-bar").getByRole("button", { name: "New", exact: true }),
    ).toHaveCount(0);
  } finally {
    await seeded.cleanup();
  }
});

test("the bar works with the sidebar collapsed, and reopening restores the project", async ({
  page,
}) => {
  // Artifacts is off on a first install; turn it on so the bar has a page of its own to open.
  await seedSidebarNavPreferences(
    page,
    [...FRESH_INSTALL_ROWS, "artifacts"].map((key) => ({ key, visible: true })),
  );
  const seeded = await openSeededWorkspace(page, "Fix the login redirect");
  try {
    const row = workspaceRow(page, seeded.workspaceId);
    const list = page.getByTestId("sidebar-project-list").filter({ visible: true });
    await expect(row).toHaveAttribute("aria-selected", "true");
    await footerScreenshot(page, "sidebar-expanded");

    await page.getByTestId("sidebar-close").click();
    await expect(list).toHaveCount(0);
    const reopen = page.getByTestId("menu-button").filter({ visible: true }).first();
    await expect(reopen).toBeVisible();
    // With the sidebar closed, Search is on the bar.
    await expect(page.getByTestId("quick-access-bar").getByTestId("sidebar-search")).toBeVisible();
    // The workspace moved up to the bar.
    await expect.poll(async () => (await reopen.boundingBox())!.x).toBeLessThan(160);
    await footerScreenshot(page, "sidebar-collapsed");

    for (const [testID, url] of [
      ["sidebar-artifacts", /artifacts/],
      ["sidebar-schedules", /schedules/],
      ["sidebar-dots", /dots/],
    ] as const) {
      await page.getByTestId(testID).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByTestId(testID)).toHaveAttribute("aria-current", "page");
    }

    await page.goBack();
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/workspace\//);
    await reopen.click();
    await expect(list).toHaveCount(1);
    await expect(row).toHaveAttribute("aria-selected", "true");
  } finally {
    await seeded.cleanup();
  }
});

test("choosing another computer keeps the open chat and becomes the New Chat default", async ({
  page,
}) => {
  const seeded = await openSeededWorkspace(page, "Fix the login redirect");
  try {
    await addOfflineHostAndReload(page, { serverId: "demo-laptop", label: "Studio laptop" });
    await expect(workspaceRow(page, seeded.workspaceId)).toHaveAttribute("aria-selected", "true");
    const workspaceUrl = page.url();
    await page.getByTestId("sidebar-hosts-trigger").click();
    const other = page.getByTestId("sidebar-host-row-demo-laptop");
    await expect(other).toBeVisible();
    await footerScreenshot(page, "computer-switcher");
    await other.click();

    await expect(other).toBeHidden();
    await expect(page).toHaveURL(workspaceUrl);
    await page.getByTestId("sidebar-global-new-workspace").click();
    await expect(page.getByTestId("host-picker-trigger")).toContainText("Studio laptop");
  } finally {
    await seeded.cleanup();
  }
});

test("the keyboard reaches every bar control in order and keeps focus on the account menu", async ({
  page,
}) => {
  await gotoAppShell(page);
  await page.getByTestId(BAR_CONTROLS[0]).focus();
  for (const testID of BAR_CONTROLS.slice(1)) {
    await page.keyboard.press("Tab");
    await expect(page.getByTestId(testID)).toBeFocused();
    await expect(page.getByTestId(testID)).toHaveAccessibleName(/\S/);
  }
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("quick-access-account-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("quick-access-account-menu")).toBeHidden();
  await expect(page.getByTestId("sidebar-account-menu")).toBeFocused();
});

test("with no projects, the Projects page is reachable from the bar, not repeated in the menu", async ({
  page,
}) => {
  await gotoAppShell(page);
  await openAccountMenu(page);
  await expect(
    page.getByTestId("quick-access-account-menu").getByTestId("sidebar-library"),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByTestId("quick-access-library").click();
  await expect(page).toHaveURL(/\/open-project$/);
});

test("signed out, the account menu offers sign-in and no team switching", async ({ page }) => {
  await gotoAppShell(page);
  await openAccountMenu(page);
  await expect(page.getByTestId("sidebar-account")).toHaveText("Sign in");
  await expect(page.getByTestId("quick-access-account-menu").getByText(/team/i)).toHaveCount(0);
});

test("signed in, the account menu names the account and offers no team switching", async ({
  page,
}) => {
  await installLocalDesktopHost(page, "demo");
  await page.addInitScript(() => {
    const host = (window as unknown as { paseoDesktop: Record<string, unknown> }).paseoDesktop;
    host.account = {
      request: async () => ({ phase: "connected", userId: "demo-user", email: "alex@example.com" }),
    };
  });
  await gotoAppShell(page);
  await openAccountMenu(page);
  await expect(page.getByTestId("quick-access-account-identity")).toHaveText("alex@example.com");
  await expect(page.getByTestId("sidebar-account")).toHaveText("Account");
  await expect(page.getByTestId("quick-access-account-menu").getByText(/team/i)).toHaveCount(0);
  await footerScreenshot(page, "account-menu");
});

test("Usage opens from the bar", async ({ page }) => {
  await installUsageReportsFixture(page, { lists: [() => claudeAndCodexReports()] });
  await gotoAppShell(page);
  await page.getByTestId("sidebar-usage-icon").click();
  await expect(page.getByTestId("usage-modal-body").filter({ visible: true })).toHaveCount(1);
  await footerScreenshot(page, "usage");
});

test("the bar gives way to the phone navigation below the breakpoint", async ({ page }) => {
  await gotoAppShell(page);
  const bar = page.getByTestId("quick-access-bar");
  await expect(bar).toBeVisible();

  await page.setViewportSize({ width: 599, height: 900 });
  await expect(bar).toHaveCount(0);
  await page.getByRole("button", { name: "Open menu", exact: true }).first().click();
  await expect(page.getByTestId("sidebar-settings").filter({ visible: true })).toBeVisible();

  await page.setViewportSize({ width: 600, height: 900 });
  await expect(bar).toBeVisible();
});

// Settings > Sidebar on a wide window: a row switched off leaves the bar, and the account menu lists
// it instead, in the saved order.
test("hiding rows takes them off the bar; the account menu keeps its destinations in order", async ({
  page,
}) => {
  await seedSidebarNavPreferences(
    page,
    ["activity", "search", "new-workspace", "library", "schedules", "dots", "artifacts"].map(
      (key) => ({ key, visible: false }),
    ),
  );
  const seeded = await openSeededWorkspace(page, "Fix the login redirect");
  const bar = page.getByTestId("quick-access-bar");
  for (const testID of ["sidebar-hosts-trigger", "quick-access-home", ...BAR_LOWER_CONTROLS]) {
    await expect(bar.getByTestId(testID)).toBeVisible();
  }
  for (const testID of [...BAR_UPPER_CONTROLS.slice(2), "sidebar-search", "sidebar-artifacts"]) {
    await expect(bar.getByTestId(testID)).toHaveCount(0);
  }
  // The project sidebar's own New chat button and Projects heading are not rows; they stay.
  for (const testID of ["sidebar-global-new-workspace", "sidebar-library"]) {
    await expect(page.getByTestId(testID).filter({ visible: true })).toBeVisible();
  }
  await openAccountMenu(page);
  const menu = page.getByTestId("quick-access-account-menu");
  const activity = (await menu.getByTestId("sidebar-activity").boundingBox())!;
  const search = (await menu.getByTestId("sidebar-search").boundingBox())!;
  expect(activity.y).toBeLessThan(search.y);
  await seeded.cleanup();
});
