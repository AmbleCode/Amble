// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { type Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";

async function openProjectHome(page: Page) {
  await page.goto("/open-project");
  await expect(page.getByText("Add a project", { exact: true })).toBeVisible();
}

// The home screen keeps growing after first paint (shared apps, setup shortcuts, the chat
// composer), so a single wheel can land before the footer exists. Scroll again until the
// footer is where a person would reach it, instead of trusting one early scroll.
async function scrollToHomeFooter(page: Page) {
  const community = page.getByTestId("community-links-discord");
  await expect(community).toBeAttached();
  await expect(async () => {
    await page.getByTestId("library-scroll").hover({ position: { x: 160, y: 40 } });
    await page.mouse.wheel(0, 1500);
    await expect(community).toBeInViewport({ ratio: 1, timeout: 1000 });
  }).toPass({ timeout: 20_000 });
}

// A start tile while there are no projects, a shortcut card after.
const providerAction = (page: Page) =>
  page
    .getByTestId("open-project-setup-providers")
    .or(page.getByTestId("library-setup-setup-providers"));

async function expectHomeActionsReachable(page: Page) {
  const providers = providerAction(page);
  const community = page.getByTestId("community-links-discord");
  await expect(providers).toBeVisible();
  await expect(community).toBeInViewport({ ratio: 1 });
  const providerBounds = await providers.boundingBox();
  const communityBounds = await community.boundingBox();
  expect(providerBounds).not.toBeNull();
  expect(communityBounds).not.toBeNull();
  expect(communityBounds!.y).toBeGreaterThanOrEqual(providerBounds!.y + providerBounds!.height);
}

test("home actions remain reachable on a short phone screen", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openProjectHome(page);
  await scrollToHomeFooter(page);
  await expectHomeActionsReachable(page);
  await page.screenshot({ path: testInfo.outputPath("home-scrolled.png") });
});

test("home actions fit on a desktop screen without overlap", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProjectHome(page);
  await expectHomeActionsReachable(page);
  await expect(providerAction(page)).toHaveCSS("-webkit-app-region", "none");
});
