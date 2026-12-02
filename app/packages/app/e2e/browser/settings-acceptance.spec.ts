import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

/**
 * Serialized Settings acceptance on the reveal-ownership freeze. Client navigation is used where a
 * retained owner matters (`page.goto` creates a fresh document and cannot create a retained stack).
 * Real app + isolated fixture; no real settings/credentials mutated.
 */

const SHOTS = "../../../output/ui-main-20260921/settings-round-3/current";

async function openSettingsRoot(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await gotoAppShell(page);
  await page.goto("/settings");
  await page.waitForTimeout(300);
}

function railButton(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).first();
}

async function expectFontTriggerFocused(page: Page) {
  const trigger = page.getByTestId("settings-appearance-font-interface-font-trigger");
  await expect(trigger).toBeFocused();
  await expect(trigger).toBeInViewport({ ratio: 1 });
}

test.describe("Settings acceptance", () => {
  test("desktop Account: direct route, rail click and return to a device group", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    await page.goto("/settings/account");
    // Account is its own page; no other section is stacked on it.
    await expect(page.getByTestId("account-settings")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("settings-continuous-list")).toHaveCount(0);

    await railButton(page, "General").click();
    await expect(page).toHaveURL(/\/settings\/general/);
    await expect(page.getByTestId("settings-detail-header-title")).toHaveText("General");

    await railButton(page, "Account").click();
    await expect(page).toHaveURL(/\/settings\/account/);
    await expect(page.getByTestId("account-settings")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/settings-account-desktop-1280.png` });
  });

  test("compact Account route renders the account pane", async ({ page }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 390, 844);
    await page.goto("/settings/account");
    await expect(page.getByTestId("account-settings")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("settings-anchor-general")).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/settings-account-390.png` });
  });

  test("desktop Appearance search reveal focuses the real font control", async ({ page }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    await page.goto("/settings/appearance");
    await page.getByTestId("settings-search-input").fill("font");
    await page.getByTestId("settings-search-result-app-appearance").click();
    await expectFontTriggerFocused(page);
    await page.screenshot({ path: `${SHOTS}/settings-appearance-search-reveal-1280.png` });
  });

  test("390 search reveal from the Settings root focuses the real font control", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 390, 844);
    // Compact search lives at the Settings root, not a desktop detail.
    await page.getByTestId("settings-search-input").fill("font");
    await page.getByTestId("settings-search-result-app-appearance").click();
    await expectFontTriggerFocused(page);
    await page.screenshot({ path: `${SHOTS}/settings-appearance-search-reveal-390.png` });
  });

  test("route-change search reveal focuses the active Appearance (retained-owner logic is unit-proven)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    // Client navigation between rail destinations. In this build the previous detail unmounts
    // (count 0), so a retained-owner stack is not inducible in the browser; the focused-owner
    // ownership logic is covered by settings-reveal-match unit tests. This is a route-change
    // reveal smoke test only.
    await railButton(page, "Appearance").click();
    await expect(page.getByTestId("settings-appearance-fonts")).toBeVisible();
    await railButton(page, "General").click();
    await expect(page).toHaveURL(/\/settings\/general/);

    await page.getByTestId("settings-search-input").fill("font");
    await page.getByTestId("settings-search-result-app-appearance").click();
    await expectFontTriggerFocused(page);
  });

  test("search resolves to the section's own page", async ({ page }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    await page.goto("/settings/general");
    // Editor is its own page; selecting its Vim row navigates there and reveals
    // the control. (Layout is Electron-only and correctly absent on web.)
    await page.getByTestId("settings-search-input").fill("vim");
    const editorResult = page.getByTestId("settings-search-result-app-editor");
    await expect(editorResult).toHaveCount(1);
    await editorResult.click();
    await expect(page).toHaveURL(/\/settings\/editor/);
    const vim = page.getByRole("switch", { name: "Vim keybindings" });
    await expect(vim).toBeVisible();
    await expect(vim).toBeInViewport({ ratio: 1 });
  });

  test("individual Appearance row search reveals and focuses the exact control", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    await page.goto("/settings/appearance");
    // Sizes and fonts are all searchable comboboxes now; each reveal focuses the
    // row's trigger, never a raw input.
    for (const [query, rowTestId] of [
      ["Interface size", "settings-appearance-font-interface-size"],
      ["Content size", "settings-appearance-font-content-size"],
      ["Code size", "settings-appearance-font-code-size"],
      ["Code font", "settings-appearance-font-code-font"],
    ] as const) {
      await page.getByTestId("settings-search-input").fill(query);
      await page.getByTestId("settings-search-result-app-appearance").click();
      const control = page.getByTestId(`${rowTestId}-trigger`);
      await expect(control).toBeFocused();
      await expect(control).toBeInViewport({ ratio: 1 });
    }
  });

  test("desktop rail exposes This device / Computer scopes and Account", async ({ page }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    await expect(page.getByTestId("settings-scope-this-device")).toBeVisible();
    await expect(page.getByTestId("settings-scope-computer")).toBeVisible();
    await expect(page.getByRole("button", { name: "Account", exact: true }).first()).toBeVisible();
    // Toggling a scope disclosure changes no destination.
    const before = page.url();
    await page.getByTestId("settings-scope-computer").click();
    expect(page.url()).toBe(before);
    await page.screenshot({ path: `${SHOTS}/settings-scopes-desktop-1280.png` });
  });

  test("390 rail exposes the three scopes", async ({ page }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 390, 844);
    await expect(page.getByTestId("settings-scope-this-device")).toBeVisible();
    await expect(page.getByTestId("settings-scope-computer")).toBeVisible();
    await expect(page.getByRole("button", { name: "Account", exact: true }).first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/settings-scopes-390.png` });
  });

  test("Guided search reveal opens Advanced before focusing the font group", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ experienceMode: "guided", theme: "dark" }),
      );
    });
    await openSettingsRoot(page, 1280, 900);
    await page.goto("/settings/appearance");
    await page.getByTestId("settings-search-input").fill("font");
    await page.getByTestId("settings-search-result-app-appearance").click();
    await expectFontTriggerFocused(page);
  });

  test("a selected interface font survives leaving and returning to Appearance", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    await page.goto("/settings/appearance");
    await page.getByTestId("settings-appearance-font-interface-font-trigger").click();
    await page.getByRole("button", { name: "Inter", exact: true }).click();
    await railButton(page, "General").click();
    await expect(page).toHaveURL(/\/settings\/general/);
    await railButton(page, "Appearance").click();
    const trigger = page.getByTestId("settings-appearance-font-interface-font-trigger");
    await expect(trigger).toBeVisible();
    await expect(trigger).toContainText("Inter");
  });

  test("390 provider labels and model counts stay within bounds", async ({ page }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 390, 844);
    await page.goto(buildSettingsHostSectionRoute(getServerId(), "ai"));
    // Compact uses the page chooser, not the desktop tab strip.
    await page.getByTestId("ai-agents-page-chooser").click();
    await page.getByTestId("ai-agents-chooser-agentSoftware").click();
    await expect(page.getByText("Your agents")).toBeVisible({ timeout: 30_000 });
    // Settle: wait for the fixture providers to finish loading, then confirm a real model count.
    await expect(page.getByText("Loading", { exact: false }).filter({ visible: true })).toHaveCount(
      0,
      { timeout: 60_000 },
    );
    await expect(
      page
        .getByText(/\d+ models?/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: 30_000 });
    const documentFitsViewport = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    await expect.poll(documentFitsViewport).toBe(true);
    // A ready row with a long label + model count keeps its trailing control inside the viewport.
    const row = page.getByText("OpenCode", { exact: false }).filter({ visible: true }).first();
    await expect(row).toBeInViewport();
    const box = await row.boundingBox();
    expect(box?.x ?? 0).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(391);
    await page.screenshot({ path: `${SHOTS}/settings-agent-software-390.png` });

    // Also capture the unavailable/disabled presentation (managed Amble AI row).
    await page.getByText("Amble AI", { exact: false }).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/settings-agent-unavailable-390.png` });
  });

  test("390 managed provider Details reveals the full diagnostic and preserves enablement", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 390, 844);
    await page.goto(buildSettingsHostSectionRoute(getServerId(), "ai"));
    await page.getByTestId("ai-agents-page-chooser").click();
    await page.getByTestId("ai-agents-chooser-agentSoftware").click();
    const details = page.getByTestId("provider-managed-amble-ai-details");
    await expect(details).toBeVisible({ timeout: 30_000 });
    const managedRow = page.getByTestId("provider-managed-amble-ai");
    // Managed entitlement controls access, so there is deliberately no enable switch here.
    expect(await managedRow.getByRole("switch").count()).toBe(0);
    await expect(managedRow.getByText("Disabled", { exact: true })).toBeVisible();
    const collapsedText = await managedRow.textContent();
    await details.scrollIntoViewIfNeeded();
    await details.click();
    const error = page.getByTestId("provider-managed-amble-ai-error");
    await expect(error).toBeVisible();
    await expect(error).toContainText("MANAGED_PROVIDER_UNAVAILABLE");
    await page.screenshot({ path: `${SHOTS}/settings-managed-error-details-390.png` });
    // Close: the collapsed row is back to its unchanged state and no switch appeared.
    await details.click();
    await expect(error).toHaveCount(0);
    expect(await managedRow.textContent()).toBe(collapsedText);
    expect(await managedRow.getByRole("switch").count()).toBe(0);
    // Reopen: the full diagnostic is reachable again.
    await details.click();
    await expect(error).toBeVisible();
    await expect(error).toContainText("MANAGED_PROVIDER_UNAVAILABLE");
  });

  test("Connections row More -> Remove shows a confirmation and Cancel keeps the row", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openSettingsRoot(page, 1280, 900);
    await page.goto(buildSettingsHostSectionRoute(getServerId(), "daemon"));
    await page.getByTestId("network-advanced-details-toggle").click();
    const more = page.locator('[data-testid^="connection-actions-"]').first();
    await expect(more).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("host-page-connections-card")).toBeVisible();

    await more.click();
    await page.locator('[data-testid^="connection-remove-"]').first().click();
    const modal = page.getByTestId("remove-connection-confirm-modal");
    await expect(modal).toBeVisible();
    // The sheet testID wraps the header only; the confirmation actions are siblings. Use the sole
    // visible Cancel, settled in viewport, without touching Remove.
    const cancel = page
      .getByRole("button", { name: "Cancel", exact: true })
      .filter({ visible: true })
      .last();
    await expect(cancel).toBeInViewport();
    await page.screenshot({ path: `${SHOTS}/settings-connection-remove-confirm-1280.png` });
    await cancel.click();
    await expect(modal).toHaveCount(0);
    await expect(more).toBeVisible();

    // Compact: the row menu and confirmation remain reachable at 390.
    await page.setViewportSize({ width: 390, height: 844 });
    await more.click();
    await page.locator('[data-testid^="connection-remove-"]').first().click();
    await expect(modal).toBeVisible();
    const cancelCompact = page
      .getByRole("button", { name: "Cancel", exact: true })
      .filter({ visible: true })
      .last();
    await expect(cancelCompact).toBeInViewport();
    await page.screenshot({ path: `${SHOTS}/settings-connection-remove-confirm-390.png` });
    await cancelCompact.click();
    await expect(modal).toHaveCount(0);
    await expect(more).toBeVisible();
  });
});
