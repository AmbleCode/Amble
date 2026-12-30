import { expect, test } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { openSettingsHost, openSettingsHostSection } from "../support/helpers/settings";

test("the computer's Permissions settings offer the Bot take-over switch", async ({
  page,
}, testInfo) => {
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsHost(page, getServerId());
  await openSettingsHostSection(page, getServerId(), "permissions");

  const toggle = page.getByRole("switch", { name: "Allow Bot take-over from other devices" });
  await expect(toggle).toBeChecked({ timeout: 30_000 });
  await toggle.scrollIntoViewIfNeeded();
  await testInfo.attach("bot-takeover-setting", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  if (process.env.AMBLE_SHOTS) {
    await page.screenshot({ path: `${process.env.AMBLE_SHOTS}/settings-bot-takeover.png` });
  }

  try {
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    // The computer keeps the switch, so it reads the same after a reload.
    await page.reload();
    await expect(toggle).not.toBeChecked({ timeout: 30_000 });
  } finally {
    if (!(await toggle.isChecked())) await toggle.click();
    await expect(toggle).toBeChecked();
  }
});
