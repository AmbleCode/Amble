import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";

test("keeps Settings labeled and the bar in place during sidebar resizing", async ({
  page,
}, testInfo) => {
  // Below 1100pt the Quick Access Bar holds Usage and the account.
  await page.setViewportSize({ width: 1000, height: 800 });
  await gotoAppShell(page);
  const handle = page.getByTestId("left-sidebar-resize-handle");
  const settings = page.getByTestId("sidebar-settings").filter({ visible: true });
  const account = page.getByTestId("sidebar-account-menu");
  await expect(handle).toBeVisible();
  const resizeTo = async (width: number) => {
    const box = await handle.boundingBox();
    if (!box) throw new Error("Missing sidebar resize handle");
    await page.mouse.move(box.x + box.width / 2, box.y + 180);
    await page.mouse.down();
    await page.mouse.move(width, box.y + 180, { steps: 12 });
    await page.mouse.up();
    await page.mouse.move(900, 100);
  };
  await resizeTo(248);
  for (const id of ["sidebar-usage-icon", "sidebar-account-menu"]) {
    await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
  }
  await account.click();
  await expect(settings.getByText("Settings", { exact: true })).toBeVisible();
  await expect(page.getByTestId("sidebar-help")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("settings-label-narrow.png") });
  await page.keyboard.press("Escape");
  await resizeTo(340);
  await account.click();
  await expect(settings.getByText("Settings", { exact: true })).toBeVisible();
  await settings.click();
  await expect(page).toHaveURL(/\/settings/);
});
