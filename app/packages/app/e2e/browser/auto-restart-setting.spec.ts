import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { connectNewWorkspaceDaemonClient } from "../support/helpers/new-workspace";
import { getServerId } from "../support/helpers/server-id";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

// Set to a directory to also save what the page looks like.
const SHOTS = process.env.AUTO_RESTART_SHOTS;

const DESKTOP = { width: 1280, height: 900 } as const;
const COMPACT = { width: 390, height: 844 } as const;

/**
 * The test computer can be mid-start when the app first loads. Nothing on a host settings page
 * renders until its config arrives, so wait for the sidebar's own connection readout and use the
 * app's Retry connection control when it reports offline. This proves the computer is reachable
 * before the page is judged, rather than leaving a cold start to look like a missing control.
 */
async function waitForComputerOnline(page: Page): Promise<void> {
  const online = page.locator(
    '[data-testid="sidebar-host-connection-status"][aria-label="Connected"]',
  );
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (
      await online
        .first()
        .isVisible()
        .catch(() => false)
    )
      return;
    const retry = page.getByRole("button", { name: "Retry connection", exact: true });
    if (
      await retry
        .first()
        .isVisible()
        .catch(() => false)
    )
      await retry.first().click();
    else await page.reload();
    await page.waitForTimeout(3_000);
  }
  await expect(online.first()).toBeVisible({ timeout: 30_000 });
}

async function openToolsPage(page: Page, serverId: string): Promise<void> {
  await openSettings(page);
  const toolsRow = page.getByTestId("settings-host-section-tools");
  if (await toolsRow.isVisible({ timeout: 10_000 }).catch(() => false)) {
    await toolsRow.click();
    return;
  }
  await page.goto(buildSettingsHostSectionRoute(serverId, "tools"));
}

test("Auto Restart is opt-in under Tools & prompts", async ({ page }) => {
  test.setTimeout(240_000);
  const client = await connectNewWorkspaceDaemonClient({ ownProjects: false });
  try {
    // A known starting point: the same off state a computer that never saved the setting has.
    await client.patchDaemonConfig({ autoRestart: false });

    await page.setViewportSize(DESKTOP);
    await gotoAppShell(page);
    await waitForComputerOnline(page);
    await openToolsPage(page, getServerId());

    const card = page.locator('[data-testid="host-page-auto-restart-card"]:visible');
    const toggle = page.locator('[data-testid="host-page-auto-restart-switch"]:visible');
    const shot = async (state: string, width: number) => {
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/auto-restart-${state}-${width}.png` });
    };
    const saved = async () => (await client.getDaemonConfig()).config.autoRestart;

    // One reload is the real recovery when the page opened before the connection was up.
    if (!(await card.isVisible({ timeout: 15_000 }).catch(() => false))) await page.reload();
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await shot("off", DESKTOP.width);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    // The choice reaches the computer's saved config, not just this render.
    await expect.poll(saved).toBe(true);
    await shot("on", DESKTOP.width);

    // "When a limit is hit" appears once Auto Restart is on; its choice is the host default.
    const policyRow = page.locator('[data-testid="host-page-limit-policy-card"]:visible');
    const savedPolicy = async () => (await client.getDaemonConfig()).config.whenUsageRunsOut;
    await expect(policyRow).toBeVisible({ timeout: 15_000 });
    await policyRow
      .getByRole("button", { name: "When a limit is hit: Switching chats only" })
      .click();
    await page.getByText("Wait", { exact: true }).click();
    await expect.poll(savedPolicy).toEqual({ default: "wait" });
    await expect(policyRow.getByText("same account", { exact: false })).toBeVisible();
    await policyRow.getByRole("button", { name: "When a limit is hit: Wait" }).click();
    await page.getByText("Switching chats only", { exact: true }).click();
    await expect.poll(savedPolicy).toEqual({});

    // Compact evidence by resizing, which is how the other responsive settings specs do it: a
    // cold deep link at 390 is replaced by the shell before the settings route settles.
    await page.setViewportSize(COMPACT);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await shot("on", COMPACT.width);

    // Leave the shared test computer as it started.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect.poll(saved).toBe(false);
    await shot("off", COMPACT.width);

    // The control moved here from the computer's runtime settings.
    await page.setViewportSize(DESKTOP);
    await page.getByTestId("settings-host-section-daemon").click();
    await expect(
      page.locator('[data-testid="host-page-idle-runtime-cleanup-card"]:visible'),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("host-page-auto-restart-card")).toHaveCount(0);
  } finally {
    await client.close().catch(() => undefined);
  }
});
