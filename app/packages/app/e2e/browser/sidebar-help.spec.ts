// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { openSettingsSection } from "../support/helpers/settings";
import {
  allChangesToggle,
  hideAllChanges,
  openWhatsNew,
  release,
  serveChangelog,
  showAllChanges,
} from "../support/helpers/changelog";
import { openSidebarHelp } from "../support/helpers/quick-access";

const GITHUB_ISSUE_DESTINATION =
  /^https:\/\/github\.com\/(?:AmbleCode\/amble-releases\/issues\/new(?:\/choose)?(?:[/?#]|$)|login\?return_to=https%3A%2F%2Fgithub\.com%2FAmbleCode%2Famble-releases%2Fissues%2Fnew$)/;
const CHANGELOG_DESTINATION =
  /^https:\/\/github\.com\/AmbleCode\/amble-releases\/releases(?:[/?#]|$)/;

async function openHelpMenu(page: Page): Promise<void> {
  await openSidebarHelp(page);
  await expect(page.getByTestId("sidebar-help-menu")).toBeVisible();
}

/** A phone keeps Help behind the footer's caret, where it opens as a page of that menu. */
async function openCompactHelpMenu(page: Page): Promise<void> {
  await page.getByTestId("sidebar-footer-overflow").click();
  await page.getByRole("menuitem", { name: "Help and support" }).click();
  await expect(page.getByTestId("sidebar-help-diagnostics")).toBeVisible();
}

async function expectDiagnosticReport(page: Page): Promise<void> {
  const sheet = page.getByTestId("app-diagnostic-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Copy diagnostic" })).toBeEnabled();
  await expect(page.getByText(/App version:/).first()).toBeVisible();
}

async function closeSheet(page: Page, testID: string): Promise<void> {
  const sheet = page.getByTestId(testID);
  await sheet.getByLabel("Close").click();
  await expect(sheet).not.toBeVisible();
}

async function expectExternalPage(
  page: Page,
  actionTestID: string,
  expectedUrl: RegExp,
): Promise<void> {
  const popupPromise = page.waitForEvent("popup");
  await page.getByTestId(actionTestID).click();
  const popup = await popupPromise;
  expect(popup.url()).toMatch(expectedUrl);
  await popup.close();
}

test("opens troubleshooting and support destinations", async ({ page }) => {
  await gotoAppShell(page);
  await expect(page.getByTestId("sidebar-account-menu")).toBeVisible();

  await test.step("opens diagnostics and keyboard shortcuts", async () => {
    await openHelpMenu(page);
    await expect(page.getByText("Help", { exact: true })).toBeVisible();
    await expect(page.getByText("Report an issue", { exact: true })).toBeVisible();
    await expect(page.getByText("What's new", { exact: true })).toBeVisible();
    await expect(page.getByTestId("sidebar-help-version")).toBeVisible();

    await page.getByTestId("sidebar-help-diagnostics").click();
    await expectDiagnosticReport(page);
    await closeSheet(page, "app-diagnostic-sheet");

    await openHelpMenu(page);
    await page.getByTestId("sidebar-help-shortcuts").click();
    await expect(page.getByTestId("keyboard-shortcuts-dialog")).toBeVisible();
    await closeSheet(page, "keyboard-shortcuts-dialog");
  });

  await test.step("opens support pages", async () => {
    await openHelpMenu(page);
    await expectExternalPage(page, "sidebar-help-github", GITHUB_ISSUE_DESTINATION);
  });

  await test.step("keeps the app version in About", async () => {
    await openSettings(page);
    await openSettingsSection(page, "about");
    const appVersionRow = page.getByTestId("settings-about-app-version");
    await expect(appVersionRow).toBeVisible();
    await expect(appVersionRow).toContainText("App version");
    await expect(appVersionRow).toContainText(/v\d+\.\d+\.\d+/);
  });
});

test("renders the changelog in the app and links the website", async ({ page }) => {
  // Highlights, a section name the app has never seen, a callout, and a fenced
  // sample whose contents look like a release heading.
  await serveChangelog(page, [
    {
      version: "9.1.0",
      date: "2026-03-04",
      body: [
        "Headline release note.",
        "",
        "> [!WARNING]",
        "> Read this before upgrading.",
        "",
        "### Sparkles",
        "",
        "- Added a brand new thing",
        "",
        "```md",
        "## 0.0.0 - 1999-01-01",
        "```",
        "",
      ],
    },
    { version: "9.0.0", date: "2026-02-01", body: ["### Fixed", "", "- Fixed an older thing", ""] },
  ]);
  await gotoAppShell(page);

  const sheet = await openWhatsNew(page);
  const latest = release(sheet, "9.1.0");
  const older = release(sheet, "9.0.0");

  await test.step("leads a release with its highlights and tucks the rest away", async () => {
    await expect(latest.getByText("March 4, 2026", { exact: true })).toBeVisible();
    await expect(latest.getByText("Headline release note.")).toBeVisible();
    await expect(latest.getByText("Added a brand new thing")).toHaveCount(0);
    await expect(latest.getByText("Fixed a crash")).toHaveCount(0);
  });

  await test.step("shows every section on request and tucks them away again", async () => {
    await showAllChanges(latest);
    await expect(latest.getByText("Sparkles", { exact: true })).toBeVisible();
    await expect(latest.getByText("Added a brand new thing")).toBeVisible();
    await expect(latest.getByText("Read this before upgrading.")).toBeVisible();
    await expect(latest.getByText("Fixed a crash")).toBeVisible();
    await expect(release(sheet, "0.0.0")).toHaveCount(0);

    await hideAllChanges(latest);
    await expect(latest.getByText("Added a brand new thing")).toHaveCount(0);
    await expect(latest.getByText("Headline release note.")).toBeVisible();
  });

  await test.step("shows a release without highlights whole", async () => {
    await expect(older.getByText("Fixed an older thing")).toBeVisible();
    await expect(allChangesToggle(older)).toHaveCount(0);
  });

  await expectExternalPage(page, "changelog-open-website", CHANGELOG_DESTINATION);
  await closeSheet(page, "changelog-sheet");
});

test("opens expanded Help & support and returns to the current page", async ({ page }) => {
  await gotoAppShell(page);
  // Startup settles on the projects page; take the address once it has.
  await expect(page).toHaveURL(/\/open-project$/);
  const originalUrl = page.url();
  await openHelpMenu(page);
  for (const action of ["shortcuts", "changelog", "diagnostics", "github"]) {
    await expect(page.getByTestId(`sidebar-help-${action}`)).toBeVisible();
  }
  await page.getByTestId("sidebar-help-center").click();
  const sheet = page.getByTestId("product-help-sheet");
  await expect(sheet).toBeVisible();
  await expect(page.getByTestId("help-result-count")).toHaveText("Articles: 55");
  await page.getByPlaceholder("Search Amble help").fill("host-key");
  await expect(page.getByTestId("help-answer-environments")).toContainText(
    "SSH authentication/host-key review",
  );
  await page.getByPlaceholder("Search Amble help").fill("no matching help answer");
  await expect(sheet.getByText("No results found", { exact: true })).toBeVisible();
  await expect(page.getByTestId("help-center-report-issue")).toBeVisible();
  await closeSheet(page, "product-help-sheet");
  expect(page.url()).toBe(originalUrl);
  await openHelpMenu(page);
  await page.getByTestId("sidebar-help-center").click();
  await expect(page.getByPlaceholder("Search Amble help")).toHaveValue("");
  await closeSheet(page, "product-help-sheet");
});

test("searches keyboard shortcuts from the sidebar help menu", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
  });
  await gotoAppShell(page);
  await openHelpMenu(page);
  await page.getByTestId("sidebar-help-shortcuts").click();

  const dialog = page.getByTestId("keyboard-shortcuts-dialog");
  const search = page.getByPlaceholder("Search shortcuts");

  await search.fill("command+n");
  await expect(dialog.getByText("New", { exact: true })).toBeVisible();

  await search.fill("interrupt");

  await expect(dialog.getByText("Interrupt agent", { exact: true })).toBeVisible();
  await expect(dialog.getByText("New", { exact: true })).toHaveCount(0);

  await search.fill("no matching shortcut");
  await expect(dialog.getByText("No results found", { exact: true })).toBeVisible();

  await search.fill("");
  await expect(dialog.getByText("New", { exact: true })).toBeVisible();
});

test("keeps diagnostics available from Settings after globalizing the sheet", async ({ page }) => {
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsSection(page, "about");

  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expectDiagnosticReport(page);
});

test.describe("compact sidebar help", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("reads Help & support on a phone and opens retained diagnostics explicitly", async ({
    page,
  }) => {
    await gotoAppShell(page);
    await openCompactSidebar(page);
    await openCompactHelpMenu(page);
    await page.getByTestId("sidebar-help-center").click();
    await expect(page.getByTestId("product-help-sheet")).toBeVisible();
    await page.getByPlaceholder("Search Amble help").fill("BOTS heading");
    await expect(page.getByTestId("help-answer-bot")).toContainText("creates a new specialist");
    await page.getByTestId("help-center-diagnostics").click();
    await expectDiagnosticReport(page);
  });

  test("footer buttons provide finger-sized targets and accept taps beyond the glyph", async ({
    page,
  }) => {
    await gotoAppShell(page);
    await openCompactSidebar(page);
    await expectFingerSizedFooterTargets(page);
    await tapHelpNearTargetEdge(page);
    await expect(page.getByTestId("sidebar-footer-overflow-menu")).toBeVisible();
    await page.getByTestId("sidebar-help-diagnostics").click();
    await expectDiagnosticReport(page);
  });

  test("offers diagnostics without advertising disabled keyboard shortcuts", async ({ page }) => {
    await gotoAppShell(page);
    await page.getByRole("button", { name: "Open menu", exact: true }).click();

    await openCompactHelpMenu(page);
    await expect(page.getByTestId("sidebar-help-shortcuts")).toHaveCount(0);
    await expect(page.getByTestId("sidebar-help-version")).toBeVisible();
    await page.getByTestId("sidebar-help-diagnostics").click();
    await expectDiagnosticReport(page);
  });
});

async function openCompactSidebar(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  await expect(page.getByTestId("sidebar-footer-bottom-line")).toBeVisible();
}

const MIN_TARGET_SIZE = 44;

async function expectFingerSizedFooterTargets(page: Page): Promise<void> {
  const buttons = page.getByTestId("sidebar-footer-bottom-line").getByRole("button");
  await expect(buttons).toHaveCount(5);
  for (const button of await buttons.all()) {
    const bounds = await button.boundingBox();
    // Layout can report a 44pt box as 43.99999, so compare at a hundredth of a point.
    expect(bounds?.width).toBeGreaterThanOrEqual(MIN_TARGET_SIZE - 0.01);
    expect(bounds?.height).toBeGreaterThanOrEqual(MIN_TARGET_SIZE - 0.01);
    // Glyphs stay at the composer toolbar size (some optically smaller); only the target grows.
    const glyphWidth = await button.locator("svg").first().getAttribute("width");
    expect(Number(glyphWidth)).toBeLessThanOrEqual(20);
  }
}

async function tapHelpNearTargetEdge(page: Page): Promise<void> {
  // A phone keeps Help behind the line's caret.
  await page.getByTestId("sidebar-footer-overflow").tap({ position: { x: 40, y: 40 } });
  await page.getByRole("menuitem", { name: "Help and support" }).tap();
}
