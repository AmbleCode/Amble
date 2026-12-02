import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { openMobileAgentSidebar } from "../support/helpers/sidebar";

test("empty project actions fit the narrow sidebar and phone drawer", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoAppShell(page);
  const card = page.getByTestId("sidebar-project-empty-state").filter({ visible: true });
  const checkActions = async () => {
    await expect(card).toBeVisible();
    for (const name of ["Add project", "Import a conversation"]) {
      const button = card.getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      await expect
        .poll(async () => {
          const bounds = await card.boundingBox();
          const action = await button.boundingBox();
          return Boolean(
            bounds &&
            action &&
            action.x >= bounds.x &&
            action.x + action.width <= bounds.x + bounds.width,
          );
        })
        .toBe(true);
      const label = button.getByText(name, { exact: true });
      expect(await label.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      );
    }
  };
  const handle = page.getByTestId("left-sidebar-resize-handle");
  await expect(handle).toBeVisible();
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 180);
  await page.mouse.down();
  await page.mouse.move(248, box.y + 180, { steps: 12 });
  await page.mouse.up();
  await checkActions();
  await page.screenshot({ path: testInfo.outputPath("empty-card-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await openMobileAgentSidebar(page);
  await checkActions();
  await page.screenshot({ path: testInfo.outputPath("empty-card-phone.png") });
});
