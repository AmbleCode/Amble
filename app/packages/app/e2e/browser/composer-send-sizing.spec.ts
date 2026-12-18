import { expect, test } from "../support/fixtures";
import {
  composerLocator,
  expectComposerVisible,
  submitMessage,
  pressInterruptShortcut,
} from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

for (const theme of ["dark", "light"] as const) {
  test(`send modes recover after submission and retain the draft (${theme})`, async ({ page }) => {
    test.setTimeout(120_000);
    const agent = await seedMockAgentWorkspace({
      repoPrefix: "send-sizing-",
      title: "Send mode sizing",
      model: "five-minute-stream",
    });
    try {
      await page.addInitScript((appearance) => {
        const settings = JSON.parse(localStorage.getItem("@paseo:app-settings") ?? "{}");
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({
            ...settings,
            theme: appearance,
            contentMaxWidth: 900,
            uiBaseFontSize: 14,
            composerIndicatorMode: "context",
          }),
        );
      }, theme);
      await page.setViewportSize({ width: 1440, height: 850 });
      await openAgentRoute(page, agent);
      await expectComposerVisible(page);
      const input = composerLocator(page);
      const root = input.locator('xpath=ancestor::*[@data-testid="message-input-root"]');
      const bar = root.getByTestId("message-input-controls-bar");
      const group = root.getByRole("radiogroup", { name: "Default send" });
      const idleSend = root.getByRole("button", { name: "Send message", exact: true });
      await expect(group).toBeVisible();
      await group.getByRole("radio", { name: "Steer", exact: true }).click();

      // The first turn adds its real context indicator. Establish that owner
      // before calculating the narrow budget instead of assuming its space is free.
      await submitMessage(page, "Prepare the conversation context");
      await agent.client.waitForAgentUpsert(
        agent.agentId,
        (snapshot) => snapshot.status === "running",
      );
      await expect(input).toHaveValue("");
      await expect(root.getByRole("button", { name: "Stop agent", exact: true })).toBeVisible();
      await pressInterruptShortcut(page);
      await agent.client.waitForAgentUpsert(
        agent.agentId,
        (snapshot) => snapshot.status === "idle",
      );
      await input.fill("Prepare the next message");
      await expect(idleSend).toBeVisible();
      await expect(group).toBeVisible();
      await expect(root.getByTestId("context-window-meter")).toBeVisible();

      // Start inline, then leave six pixels of spare width. A temporary change
      // in Send/Stop controls must not trap the selector in the one-icon state.
      await root.evaluate((node) => {
        const toolbar = node.querySelector('[data-testid="message-input-controls-bar"]')!;
        const left = toolbar.children[0];
        const right = toolbar.children[1];
        const occupied = Math.max(
          left.getBoundingClientRect().left,
          ...Array.from(
            left.querySelectorAll("button,[role=button],[role=combobox],input"),
            (control) => control.getBoundingClientRect().right,
          ),
        );
        const gap = Number.parseFloat(getComputedStyle(right).columnGap) || 0;
        const free = right.getBoundingClientRect().left - occupied - gap * 2;
        const width = node.getBoundingClientRect().width - free + 98;
        node.style.width = `${width}px`;
        node.style.maxWidth = `${width}px`;
        node.style.flexShrink = "0";
      });
      await expect(group).toBeVisible();
      const barHeight = (await bar.boundingBox())!.height;
      await submitMessage(page, "Keep working while I prepare the next message");
      await agent.client.waitForAgentUpsert(
        agent.agentId,
        (snapshot) => snapshot.status === "running",
      );
      await expect(input).toHaveValue("");
      const draft = "Keep this draft and the selected send mode";
      await input.fill(draft);
      await expect(root.getByRole("button", { name: "Send and steer", exact: true })).toBeVisible();
      await pressInterruptShortcut(page);
      await agent.client.waitForAgentUpsert(
        agent.agentId,
        (snapshot) => snapshot.status === "idle",
      );
      await expect(idleSend).toBeVisible();
      await expect(group).toBeVisible();
      await expect(group.getByRole("radio", { name: "Steer", exact: true })).toBeChecked();
      await expect(input).toHaveValue(draft);
      expect((await bar.boundingBox())!.height).toBe(barHeight);

      // Use the actual application's theme, then inspect the settled toolbar.
      await root.evaluate((node) => {
        node.style.width = "";
        node.style.maxWidth = "";
      });
      await expect(group).toBeVisible();
      await input.click();
      const radios = group.getByRole("radio");
      const appearances = await radios.evaluateAll((nodes) =>
        nodes.map((node) => {
          const style = getComputedStyle(node);
          return { border: style.borderColor, background: style.backgroundColor };
        }),
      );
      expect(appearances[1]).toEqual(appearances[0]);
      await page.screenshot({
        path: path.resolve("../../../output/composer-send-sizing-20261010", `${theme}-desktop.png`),
      });

      await page.setViewportSize({ width: 390, height: 850 });
      await expect(group).toBeVisible();
      await expect(input).toHaveValue(draft);
      await page.screenshot({
        path: path.resolve("../../../output/composer-send-sizing-20261010", `${theme}-compact.png`),
      });
      await page.setViewportSize({ width: 1440, height: 850 });
      await expect(group).toBeVisible();
      await expect(input).toHaveValue(draft);
    } catch (error) {
      const geometry = await page.getByTestId("message-input-root").evaluateAll((nodes) => {
        const results = [];
        for (const node of nodes) {
          const toolbar = node.querySelector('[data-testid="message-input-controls-bar"]')!;
          if (!toolbar) continue;
          const left = toolbar.children[0];
          const right = toolbar.children[1];
          const occupied = Math.max(
            left.getBoundingClientRect().left,
            ...Array.from(
              left.querySelectorAll("button,[role=button],[role=combobox],input"),
              (control) => control.getBoundingClientRect().right,
            ),
          );
          const gap = Number.parseFloat(getComputedStyle(right).columnGap) || 0;
          results.push({
            root: node.getBoundingClientRect().toJSON(),
            bar: toolbar.getBoundingClientRect().toJSON(),
            free: right.getBoundingClientRect().left - occupied - gap * 2,
            inline: node
              .querySelector('[data-testid="message-input-send-behavior-toolbar"]')
              ?.getAttribute("style"),
            menu: node
              .querySelector('[data-testid="message-input-send-behavior-menu"]')
              ?.getAttribute("style"),
            radios: Array.from(node.querySelectorAll('[role="radio"]'), (radio) => ({
              name: radio.getAttribute("aria-label"),
              checked: radio.getAttribute("aria-checked"),
            })),
          });
        }
        return results;
      });
      // Without the folder the diagnostic write fails and hides the real error.
      await mkdir(path.resolve("../../../output/composer-send-sizing-20261010"), {
        recursive: true,
      });
      await writeFile(
        path.resolve("../../../output/composer-send-sizing-20261010", `${theme}-diagnostic.json`),
        JSON.stringify(geometry, null, 2),
      );
      await page.screenshot({
        path: path.resolve(
          "../../../output/composer-send-sizing-20261010",
          `${theme}-diagnostic.png`,
        ),
      });
      throw error;
    } finally {
      await agent.cleanup();
    }
  });
}
