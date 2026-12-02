import { test, expect } from "../support/fixtures";

test.setTimeout(180_000);
// Headless Chromium hides native scrollbars by default. Exercise the shipping browser control.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

for (const theme of ["dark", "light"] as const) {
  test(`crowded chat tabs have a draggable horizontal scrollbar in ${theme}`, async ({
    page,
    withWorkspace,
    e2eWorkerClient,
  }, testInfo) => {
    await page.addInitScript((selectedTheme) => {
      localStorage.setItem("@paseo:app-settings", JSON.stringify({ theme: selectedTheme }));
    }, theme);
    const workspace = await withWorkspace({ prefix: "chat-scrollbar-" });
    // Seed before opening the UI, avoiding competing creation and auto-open label writes.
    for (let index = 0; index < 24; index += 1) {
      await e2eWorkerClient.createAgent({
        provider: "mock",
        cwd: workspace.repoPath,
        workspaceId: workspace.workspaceId,
        title: `Chat ${index + 1}: Review the application's navigation and keep my draft`,
      });
    }
    await page.setViewportSize({ width: 4000, height: 800 });
    await workspace.navigateTo();
    const row = page.getByTestId("workspace-tabs-row").filter({ visible: true }).first();
    const scroller = row.getByTestId("workspace-tabs-scroll");
    const chats = row.locator('[data-testid^="workspace-tab-agent_"]');
    await expect(chats).toHaveCount(24);
    await expect(row).toHaveCSS("height", "36px");

    for (const width of [1280, 900]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(row).toHaveCSS("height", "44px");
      await expect(scroller).toHaveCSS("scrollbar-width", "thin");
      await scroller.evaluate((element) => {
        element.scrollLeft = 0;
      });
      await chats.first().hover();
      await page.mouse.wheel(0, 320);
      await expect
        .poll(() => scroller.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(100);
      await page.mouse.wheel(0, -320);
      await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBe(0);
      // Start at the beginning, then use only the actual browser scrollbar to reach the end.
      await scroller.evaluate((element) => {
        element.scrollLeft = 0;
      });
      await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBe(0);
      const metrics = await scroller.evaluate((element) => {
        if (!(element instanceof HTMLElement))
          throw new Error("Chat scroller is not an HTML element");
        const box = element.getBoundingClientRect();
        return {
          x: box.x,
          y: box.bottom - (element.offsetHeight - element.clientHeight) / 2,
          viewport: element.clientWidth,
          content: element.scrollWidth,
        };
      });
      expect(metrics.content).toBeGreaterThan(metrics.viewport);
      const thumbCenter = (metrics.viewport * metrics.viewport) / metrics.content / 2;
      await page.mouse.move(metrics.x + thumbCenter, metrics.y);
      await page.mouse.down();
      await page.mouse.move(metrics.x + metrics.viewport - 8, metrics.y, { steps: 12 });
      await page.mouse.up();
      await expect
        .poll(() => scroller.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(100);
      const lastChat = chats.last();
      await expect(lastChat).toBeInViewport({ ratio: 1 });
      await lastChat.click({ position: { x: 12, y: 13 } });
      await expect(lastChat).toHaveAttribute("aria-selected", "true");
      await expect(row.getByTestId("workspace-new-tab-button")).toBeInViewport({ ratio: 1 });
      expect(
        await scroller.evaluate((element) => element.scrollHeight - element.clientHeight),
      ).toBe(0);
      await page.screenshot({ path: testInfo.outputPath(`chat-scrollbar-${theme}-${width}.png`) });
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(scroller).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
}
