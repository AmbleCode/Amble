import { expect, test } from "../support/fixtures";
import { composerLocator, expectComposerVisible } from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { en } from "../../src/i18n/resources/en";

for (const theme of ["dark", "light"] as const) {
  test(`send modes stay inline and keep the draft (${theme})`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "inline-send-modes-",
      title: "Composer alignment and draft retention",
    });
    try {
      await page.addInitScript((selectedTheme) => {
        if (sessionStorage.getItem("inline-send-settings-seeded")) return;
        sessionStorage.setItem("inline-send-settings-seeded", "1");
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({
            theme: selectedTheme,
            sendBehavior: "steer",
            ...(selectedTheme === "light" ? { uiBaseFontSize: 21 } : {}),
          }),
        );
      }, theme);
      await page.setViewportSize({ width: 1440, height: 900 });
      await openAgentRoute(page, agent);
      await expectComposerVisible(page);
      const input = composerLocator(page);
      const draft = "Keep this draft while I choose how to send the next message. ".repeat(12);
      await input.fill(draft);
      const composer = page.getByTestId("message-input-root").filter({ visible: true }).first();
      const selector = composer.getByRole("radiogroup", {
        name: en.settings.general.defaultSend.label,
      });
      const radio = (behavior: "interrupt" | "steer" | "queue") =>
        composer.getByTestId(`send-behavior-${behavior}-radio`);
      await expect(radio("steer")).toBeChecked();
      for (const width of [1440, 720, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const options = selector.getByRole("radio");
        await expect(options).toHaveCount(3);
        await expect(options.first()).toBeVisible();
        if (width === 1440) {
          for (const behavior of ["interrupt", "steer", "queue"] as const) {
            await radio(behavior).hover();
            const tooltip = page.getByTestId(`send-behavior-${behavior}-inline-tooltip`);
            await expect(tooltip).toContainText(en.settings.general.defaultSend.options[behavior]);
            await expect(tooltip).toContainText(
              en.settings.general.defaultSend.descriptions[behavior],
            );
            await page.mouse.move(0, 0);
          }
        }
        const measure = () =>
          options.evaluateAll((buttons) =>
            buttons.map((button) => {
              const r = button.getBoundingClientRect();
              return {
                left: r.left,
                right: r.right,
                top: r.top,
                icons: button.querySelectorAll("svg").length,
              };
            }),
          );
        // The composer reflows after the window resizes; measure once it has settled inside it.
        await expect
          .poll(async () => Math.max(...(await measure()).map((box) => box.right)))
          .toBeLessThanOrEqual(width);
        const bounds = await measure();
        for (let i = 0; i < bounds.length; i++) {
          expect(bounds[i].icons).toBe(1);
          expect(bounds[i].top).toBe(bounds[0].top);
          expect(bounds[i].right).toBeLessThanOrEqual(width);
          expect(bounds[i].left).toBeGreaterThanOrEqual(0);
          if (i > 0) expect(bounds[i].left).toBeGreaterThanOrEqual(bounds[i - 1].right);
        }
        await page.screenshot({ path: testInfo.outputPath(`inline-modes-${theme}-${width}.png`) });
        await radio("queue").click();
        await expect(radio("queue")).toBeChecked();
        await expect(input).toHaveValue(draft);
        await radio("steer").click();
        await expect(radio("steer")).toBeChecked();
      }
      await radio("interrupt").click();
      await expect(radio("interrupt")).toBeChecked();
      await page.reload();
      await expect(radio("interrupt")).toBeChecked();
      await expect(input).toHaveValue(draft);
    } finally {
      await agent.cleanup();
    }
  });
}
