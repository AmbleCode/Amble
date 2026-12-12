// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { test } from "../support/fixtures";
import {
  expectToolbarNeverCondensedOrClipped,
  recordToolbarFramesFromLoad,
  withComposerControlsExample,
  withPickerComposerItem,
  withToggleAndWatcherComposerItems,
} from "../support/helpers/plugin-composer-items";

// The quick-access rail and sidebar take part of the window, so these are the window widths
// that leave the toolbar the widths each case asserts.
const ROOMY_WINDOW = 1140;
const TIGHT_WINDOW = 990;

test("a narrow composer's overflow sheet shows a plugin item's row", async ({ page }) => {
  test.setTimeout(120_000);
  await withComposerControlsExample(page, async (composer) => {
    await composer.narrowTheWindow();
    await composer.openAgentFeatures();
    await composer.expectFeatureRow("Needs review");
    await composer.expectFeatureRow("Insert checklist");
  });
});

test("a toolbar with room keeps a plugin toggle inline at full density", async ({ page }) => {
  test.setTimeout(120_000);
  await withToggleAndWatcherComposerItems(page, async (composer) => {
    // Wider than what renders, too narrow for two 125-wide "Plugin item" estimates.
    await composer.setWindowWidth(ROOMY_WINDOW);
    await composer.expectToolbarWidthBetween(470, 620);
    await composer.expectToggleInlineAtFullDensity();
  });
});

test("a toolbar without room moves a plugin toggle to the overflow sheet and back", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await withToggleAndWatcherComposerItems(page, async (composer) => {
    await composer.setWindowWidth(ROOMY_WINDOW);
    await composer.expectToggleInlineAtFullDensity();
    // Too narrow for full labels, wide enough that the controls have not folded away.
    await composer.setWindowWidth(TIGHT_WINDOW);
    await composer.expectToolbarWidthBetween(300, 395);
    await composer.expectToggleInOverflow();
    await composer.closeOverflowSheet();
    await composer.setWindowWidth(ROOMY_WINDOW);
    await composer.expectToggleInlineAtFullDensity();
  });
});

test("an open plugin picker closes when its trigger moves to the overflow", async ({ page }) => {
  test.setTimeout(120_000);
  await withPickerComposerItem(page, async (composer) => {
    await composer.setWindowWidth(ROOMY_WINDOW);
    await composer.openInlinePicker();
    await composer.setWindowWidth(TIGHT_WINDOW);
    await composer.expectToolbarWidthBetween(300, 395);
    await composer.expectPickerClosed();
  });
});

test("the toolbar settles on one density without flipping as the window widens", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await withToggleAndWatcherComposerItems(page, async (composer) => {
    await composer.setWindowWidth(TIGHT_WINDOW);
    await composer.expectToolbarWidthBetween(300, 395);
    await composer.startRecordingDensity();
    for (let width = TIGHT_WINDOW; width <= ROOMY_WINDOW; width += 8)
      await composer.setWindowWidth(width);
    await composer.expectAtMostOneDensityChange();
  });
});

test("a toolbar with room never paints condensed or clipped while the plugin loads", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: ROOMY_WINDOW, height: 800 });
  await recordToolbarFramesFromLoad(page);
  await withToggleAndWatcherComposerItems(page, async (composer) => {
    await composer.expectToggleInlineAtFullDensity();
    await expectToolbarNeverCondensedOrClipped(page);
  });
});
