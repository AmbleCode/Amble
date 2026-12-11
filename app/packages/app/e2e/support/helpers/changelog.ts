// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, type Locator, type Page } from "@playwright/test";
import { openSidebarHelp } from "./quick-access";

const CHANGELOG_SOURCE_URL =
  "https://api.github.com/repos/AmbleCode/amble-releases/releases?per_page=30";

/**
 * Serves published Amble release records without contacting the release service.
 *
 * The sheet renders whatever the document contains, so a fixture is how a test
 * states which authoring shapes it cares about.
 */
export async function serveChangelog(
  page: Page,
  releases: {
    version: string;
    date: string;
    body: string[];
  }[],
): Promise<void> {
  await page.route(CHANGELOG_SOURCE_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        releases.map((entry) => ({
          tag_name: entry.version,
          published_at: `${entry.date}T12:00:00Z`,
          draft: false,
          prerelease: true,
          body: entry.body.join("\n"),
        })),
      ),
    }),
  );
}

export async function openWhatsNew(page: Page): Promise<Locator> {
  await openSidebarHelp(page);
  await expect(page.getByTestId("sidebar-help-menu")).toBeVisible();
  await page.getByTestId("sidebar-help-changelog").click();

  const sheet = page.getByTestId("changelog-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

export function release(sheet: Locator, version: string): Locator {
  return sheet.getByTestId(`changelog-release-${version}`);
}

/** The one control a release with highlights has for its sections, in either state. */
export function allChangesToggle(entry: Locator): Locator {
  return entry.getByRole("button", { name: /^(Show|Hide) all changes$/ });
}

export async function showAllChanges(entry: Locator): Promise<void> {
  await entry.getByRole("button", { name: "Show all changes" }).click();
  await expect(entry.getByRole("button", { name: "Hide all changes" })).toBeVisible();
}

export async function hideAllChanges(entry: Locator): Promise<void> {
  await entry.getByRole("button", { name: "Hide all changes" }).click();
  await expect(entry.getByRole("button", { name: "Show all changes" })).toBeVisible();
}
