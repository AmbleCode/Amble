import { expect, test } from "../support/fixtures";
import { composerLocator, expectComposerVisible } from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { en } from "../../src/i18n/resources/en";

for (const theme of ["dark", "light"] as const) {
  test(`send modes expand inline and stay aligned (${theme})`, async ({ page }, testInfo) => {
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
      const trigger = composer.getByTestId("composer-send-behavior-overflow");
      const selector = composer.getByTestId("composer-send-behavior");
      const send = composer.getByRole("button", { name: "Send message", exact: true });
      await trigger.hover();
      await expect(page.getByTestId("send-behavior-steer-tooltip")).toContainText(
        en.settings.general.defaultSend.descriptions.steer,
      );
      await page.mouse.move(0, 0);
      for (const width of [1440, 720, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(trigger).toBeVisible();
        const triggerRect = (await trigger.boundingBox())!;
        const sendRect = (await send.boundingBox())!;
        const collapsedText = (await input.boundingBox())!;
        if (width >= 720) {
          expect(
            Math.abs(triggerRect.x + triggerRect.width / 2 - sendRect.x - sendRect.width / 2),
          ).toBeLessThan(0.5);
        }
        await trigger.click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        const options = selector.getByRole("button");
        await expect(options).toHaveCount(3);
        if (width === 1440) {
          for (const behavior of ["interrupt", "steer", "queue"] as const) {
            await composer.getByTestId(`send-behavior-${behavior}`).hover();
            const tooltip = page.getByTestId(`send-behavior-${behavior}-tooltip`);
            await expect(tooltip).toContainText(en.settings.general.defaultSend.options[behavior]);
            await expect(tooltip).toContainText(
              en.settings.general.defaultSend.descriptions[behavior],
            );
            await page.mouse.move(0, 0);
          }
        }
        const bounds = await options.evaluateAll((buttons) =>
          buttons.map((button) => {
            const r = button.getBoundingClientRect();
            return {
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
              icons: button.querySelectorAll("svg").length,
            };
          }),
        );
        for (let i = 0; i < bounds.length; i++) {
          expect(bounds[i].icons).toBe(1);
          expect(bounds[i].top).toBe(bounds[0].top);
          expect(bounds[i].right).toBeLessThanOrEqual(width);
          expect(bounds[i].left).toBeGreaterThanOrEqual(0);
          if (i > 0) expect(bounds[i].left).toBeGreaterThanOrEqual(bounds[i - 1].right);
        }
        if (width >= 720) {
          const text = (await input.boundingBox())!;
          for (const dimension of ["x", "y", "width", "height"] as const) {
            expect(text[dimension]).toBeCloseTo(collapsedText[dimension], 1);
          }
          expect(bounds[0].left).toBeLessThan(text.x + text.width);
          expect(bounds[0].top).toBeLessThan(text.y + text.height);
          expect(bounds[0].bottom).toBeGreaterThan(text.y);
          const expandedSend = (await send.boundingBox())!;
          expect(
            Math.abs(
              (bounds[2].left + bounds[2].right) / 2 - expandedSend.x - expandedSend.width / 2,
            ),
          ).toBeLessThan(0.5);
        }
        await page.mouse.move(0, 0);
        await page.waitForFunction(() =>
          document.getAnimations().every((animation) => {
            const iterations = animation.effect?.getTiming().iterations;
            return (
              iterations === Infinity || (!animation.pending && animation.playState !== "running")
            );
          }),
        );
        await page.screenshot({ path: testInfo.outputPath(`inline-modes-${theme}-${width}.png`) });
        await composer.getByTestId("send-behavior-queue").click();
        await expect(trigger).toHaveAttribute("aria-label", "Mode: Queue");
        await expect(input).toHaveValue(draft);
        await trigger.click();
        await composer.getByTestId("send-behavior-steer").click();
        await expect(trigger).toHaveAttribute("aria-label", "Mode: Steer");
      }
      await trigger.click();
      await composer.getByTestId("send-behavior-interrupt").click();
      await expect(trigger).toHaveAttribute("aria-label", "Mode: Interrupt");
      await page.reload();
      await expect(trigger).toHaveAttribute("aria-label", "Mode: Interrupt");
      await expect(input).toHaveValue(draft);
    } finally {
      await agent.cleanup();
    }
  });
}
