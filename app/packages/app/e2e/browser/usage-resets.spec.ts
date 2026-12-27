import { test, expect } from "../support/fixtures";
import { installUsageReportsFixture } from "../support/helpers/usage-reports";
import type { UsageReportEntry } from "@getpaseo/protocol/messages";
import path from "node:path";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { expectComposerVisible } from "../support/helpers/composer";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { openCompactSidebar, openUsageAccounts } from "../support/helpers/usage-sidebar-item";
import { getServerId } from "../support/helpers/server-id";
import { openSettingsHostSection } from "../support/helpers/settings";

// The full-page Usage overview (/usage) was removed; the card with its reset control lives in
// the host Settings Usage section, inside its account's drawer.
async function openHostUsageSection(page: import("@playwright/test").Page): Promise<void> {
  await gotoAppShell(page);
  // A phone starts with the sidebar closed, and Settings is reached through it.
  if ((page.viewportSize()?.width ?? 0) < 600) await openCompactSidebar(page);
  await openSettings(page);
  await openSettingsHostSection(page, getServerId(), "usage");
  await openUsageAccounts(page.locator("body"));
}

const shots = path.resolve(__dirname, "../../../../../output/usage-resets/integrated");
const report = (usedPct: number): UsageReportEntry => ({
  id: "codex:fixture-account",
  sourceId: "codex",
  sourceLabel: "Codex",
  account: { label: "robinson.long.account@example-company.test" },
  fetchedAt: new Date().toISOString(),
  report: {
    status: "available",
    planLabel: "Pro",
    windows: [
      { id: "session", label: "Session", usedPct, headline: true },
      { id: "weekly", label: "Weekly", usedPct: 65 },
    ],
  },
});

for (const [width, theme] of [
  [390, "light"],
  [1280, "dark"],
] as const)
  test(`context details show resets only when available at ${width} (${theme})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    let count = 0;
    const fixture = await installUsageReportsFixture(page, {
      lists: [[report(65)]],
      agentReportIds: ["codex:fixture-account"],
      resets: {
        read: () => ({ status: "ready", availableCount: count, expiresAt: null }),
        consume: () => "reset",
      },
    });
    const session = await seedMockAgentWorkspace({
      repoPrefix: "context-reset-visibility-",
      title: "Context reset visibility",
      initialPrompt: "emit 32000 byte file agent stream payload",
    });
    try {
      await openAgentRoute(page, session);
      await expectComposerVisible(page);
      const trigger = page.getByTestId("context-window-meter");
      if (width < 600) await trigger.click();
      else await trigger.hover();
      const details = page.getByRole("dialog", { name: "Context window", exact: true });
      await expect(details).toBeVisible();
      if (width >= 600) await details.hover();
      await fixture.waitForListRequests(1);
      const refresh = details.getByRole("button", { name: "Refresh Codex", exact: true });
      await expect(refresh).toBeVisible();
      await expect(details.getByTestId("usage-reset-control")).toHaveCount(0);
      await expect(details.getByRole("progressbar", { name: "Context window" })).toBeVisible();
      await page.screenshot({
        path: path.resolve(
          __dirname,
          `../../../../../output/context-reset-visibility-20261017/hidden-${width}.png`,
        ),
      });
      count = 1;
      await refresh.click();
      await expect(details.getByRole("button", { name: "Use reset", exact: true })).toBeVisible();
      await expect(details.getByText("1 available", { exact: true })).toBeVisible();
      await page.screenshot({
        path: path.resolve(
          __dirname,
          `../../../../../output/context-reset-visibility-20261017/available-${width}.png`,
        ),
      });
      count = 0;
      await refresh.click();
      await expect(details.getByTestId("usage-reset-control")).toHaveCount(0);
      await expect(refresh).toBeVisible();
    } finally {
      await session.cleanup();
    }
  });

for (const width of [390, 1280])
  test(`earned reset confirmation and result in the real renderer at ${width}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    let redeemed = false;
    const keys: string[] = [];
    await installUsageReportsFixture(page, {
      lists: [() => [report(redeemed ? 5 : 90)]],
      resets: {
        read: () => ({
          status: "ready",
          availableCount: redeemed ? 1 : 2,
          expiresAt: "2026-10-02T12:00:00.000Z",
        }),
        consume: (key) => {
          keys.push(key);
          redeemed = true;
          return "reset";
        },
      },
    });
    await openHostUsageSection(page);
    const useReset = page.getByRole("button", { name: "Use reset", exact: true }).first();
    await expect(useReset).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("2 available", { exact: true }).first()).toBeVisible();
    await page.screenshot({ path: path.join(shots, `available-${width}.png`), fullPage: true });
    page.once("dialog", (dialog) => dialog.dismiss());
    await useReset.click();
    expect(keys).toHaveLength(0);
    page.once("dialog", (dialog) => {
      expect(dialog.message()).toContain("robinson.long.account@example-company.test");
      return dialog.accept();
    });
    await useReset.click();
    await expect(page.getByText("Reset applied", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("1 available", { exact: true }).first()).toBeVisible();
    expect(keys).toHaveLength(1);
    await page.screenshot({ path: path.join(shots, `applied-${width}.png`), fullPage: true });
  });

test("an unknown reset result keeps its key across a renderer reload", async ({ page }) => {
  test.setTimeout(180_000);
  const keys: string[] = [];
  await installUsageReportsFixture(page, {
    lists: [[report(90)]],
    resets: {
      read: () => ({ status: "ready", availableCount: 1, expiresAt: null }),
      consume: (key) => {
        keys.push(key);
        return keys.length === 1 ? { error: "Connection interrupted" } : "alreadyRedeemed";
      },
    },
  });
  await openHostUsageSection(page);
  const useReset = page.getByRole("button", { name: "Use reset", exact: true }).first();
  await expect(useReset).toBeVisible({ timeout: 60_000 });
  page.once("dialog", (dialog) => dialog.accept());
  await useReset.click();
  await expect(
    page.getByRole("button", { name: "Check reset result", exact: true }).first(),
  ).toBeVisible();
  await page.reload();
  await openUsageAccounts(page.locator("body"));
  const retry = page.getByRole("button", { name: "Check reset result", exact: true }).first();
  await expect(retry).toBeVisible({ timeout: 60_000 });
  page.once("dialog", (dialog) => dialog.accept());
  await retry.click();
  await expect(page.getByText("Reset applied", { exact: true }).first()).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});
