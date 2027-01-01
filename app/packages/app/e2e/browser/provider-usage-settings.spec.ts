import { expect, test } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { installProviderUsageFixture } from "../support/helpers/provider-usage";
import { getServerId } from "../support/helpers/server-id";
import { openSettingsHostSection } from "../support/helpers/settings";
import { openUsageAccounts } from "../support/helpers/usage-sidebar-item";

test.describe("provider usage settings", () => {
  test("renders enabled providers returned by the daemon usage RPC", async ({ page }) => {
    test.setTimeout(120_000);
    const serverId = getServerId();
    const usageFixture = await installProviderUsageFixture(page, [
      {
        fetchedAt: "2026-06-19T00:00:00.000Z",
        providers: [
          {
            providerId: "claude",
            displayName: "Claude",
            status: "available",
            planLabel: "Max 20x",
            windows: [{ id: "session", label: "Session", usedPct: 7 }],
          },
          {
            providerId: "codex",
            displayName: "Codex",
            status: "available",
            planLabel: "Pro 20x",
            windows: [{ id: "weekly", label: "Weekly", usedPct: 29 }],
          },
          {
            providerId: "glm",
            displayName: "GLM coding plan",
            status: "available",
            planLabel: "GLM coding plan",
            sourceLabel: "OpenUsage 0.6.27",
            windows: [
              { id: "biweekly", label: "Biweekly", usedPct: 23 },
              { id: "daily", label: "Daily", remainingPct: 30 },
            ],
            balances: [
              { id: "credits", label: "Credits", remaining: 1234, unit: "credits" },
              { id: "extra", label: "Extra usage", used: 5, limit: 20, unit: "usd" },
            ],
            details: [{ id: "valid", label: "Valid until", value: "2026-12-31" }],
          },
        ],
      },
    ]);

    await gotoAppShell(page);
    await openSettings(page);
    // The sidebar's Usage row may already have read the reports; the page reads them itself.
    const requestsBefore = usageFixture.requestCount();
    await openSettingsHostSection(page, serverId, "usage");
    await usageFixture.waitForRequestCount(requestsBefore + 1);

    const card = page.getByTestId("usage-card");
    await expect(card).toBeVisible({ timeout: 10_000 });
    // Usage lists one collapsed drawer per account under its provider.
    await openUsageAccounts(card);
    await expect(card.getByTestId("usage-provider-claude")).toContainText("Claude");
    await expect(card.getByTestId("usage-provider-codex")).toContainText("Codex");
    await expect(card.getByTestId("usage-provider-glm")).toContainText("GLM coding plan");
    await expect(card.getByText("Biweekly", { exact: true })).toBeVisible();
    await expect(card.getByText("Daily", { exact: true })).toBeVisible();
    await expect(card.getByText("70%")).toBeVisible();
    await expect(card.getByText("Credits", { exact: true })).toBeVisible();
    await expect(card.getByText("1,234 left", { exact: true })).toBeVisible();
    await expect(card.getByText("Extra usage", { exact: true })).toBeVisible();
    await expect(card.getByText("$5.00 / $20.00", { exact: true })).toBeVisible();
    await expect(card.getByText("Valid until", { exact: true })).toBeVisible();
    await expect(card.getByText("2026-12-31", { exact: true })).toBeVisible();
  });

  test("hides switched-off providers at desktop and phone widths", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const serverId = getServerId();
    await installProviderUsageFixture(
      page,
      [
        {
          fetchedAt: "2026-10-02T00:00:00.000Z",
          providers: [
            {
              providerId: "claude",
              displayName: "Claude",
              status: "available",
              planLabel: null,
              windows: [{ id: "session", label: "Session", usedPct: 15 }],
            },
            {
              providerId: "codex",
              displayName: "Codex",
              status: "unavailable",
              planLabel: null,
              windows: [],
            },
            {
              providerId: "cursor",
              displayName: "Cursor",
              status: "available",
              planLabel: null,
              windows: [{ id: "session", label: "Session", usedPct: 42 }],
            },
            {
              providerId: "copilot",
              displayName: "GitHub Copilot",
              status: "unavailable",
              planLabel: null,
              windows: [],
            },
            {
              providerId: "opencode-go",
              displayName: "OpenCode Go",
              status: "available",
              planLabel: null,
              windows: [{ id: "weekly", label: "Weekly", usedPct: 10 }],
            },
          ],
        },
      ],
      [
        { provider: "claude", enabled: true, status: "ready" },
        { provider: "codex", enabled: true, status: "unavailable" },
        { provider: "cursor", enabled: false, status: "ready" },
        { provider: "copilot", enabled: false, status: "unavailable" },
        {
          provider: "saved-go-key",
          directKeySource: "opencode-go",
          enabled: true,
          status: "ready",
        },
      ],
    );
    await gotoAppShell(page);
    await openSettings(page);
    await openSettingsHostSection(page, serverId, "usage");
    const card = page.getByTestId("usage-card");
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await openUsageAccounts(card);
      await expect(card.getByTestId("usage-provider-claude")).toBeVisible();
      await expect(card.getByTestId("usage-provider-codex")).toBeVisible();
      await expect(card.getByText("Unavailable", { exact: true })).toBeVisible();
      await expect(card.getByTestId("usage-provider-opencode-go")).toBeVisible();
      await expect(card.getByText("Cursor", { exact: true })).toHaveCount(0);
      await expect(card.getByText("GitHub Copilot", { exact: true })).toHaveCount(0);
      await card.screenshot({ path: testInfo.outputPath(`enabled-providers-${width}.png`) });
    }
  });

  test("refresh invalidates and refetches usage", async ({ page }) => {
    test.setTimeout(120_000);
    const serverId = getServerId();
    const usageFixture = await installProviderUsageFixture(
      page,
      [
        {
          fetchedAt: "2026-06-19T00:00:00.000Z",
          providers: [
            {
              providerId: "glm",
              displayName: "GLM coding plan",
              status: "available",
              planLabel: "GLM coding plan",
              windows: [{ id: "biweekly", label: "Biweekly", usedPct: 23 }],
            },
          ],
        },
        {
          fetchedAt: "2026-06-19T00:01:00.000Z",
          providers: [
            {
              providerId: "glm",
              displayName: "GLM coding plan",
              status: "available",
              planLabel: "GLM coding plan",
              windows: [{ id: "biweekly", label: "Biweekly", usedPct: 64 }],
            },
          ],
        },
      ],
      undefined,
      { advanceHostPayloadOnRefresh: true },
    );

    await gotoAppShell(page);
    await openSettings(page);
    await openSettingsHostSection(page, serverId, "usage");
    await usageFixture.waitForRequestCount(1);
    const card = page.getByTestId("usage-card");
    await openUsageAccounts(card);
    await expect(card.getByText("23%")).toBeVisible({ timeout: 30_000 });

    await card.getByTestId("usage-refresh-all").click();
    await usageFixture.waitForRequestCount(2);

    expect(usageFixture.requestCount()).toBeGreaterThanOrEqual(2);
    await expect(page.getByText("64%")).toBeVisible({ timeout: 15_000 });
  });

  test("one provider error does not collapse the usage list", async ({ page }) => {
    test.setTimeout(120_000);
    const serverId = getServerId();
    await installProviderUsageFixture(page, [
      {
        fetchedAt: "2026-06-19T00:00:00.000Z",
        providers: [
          {
            providerId: "claude",
            displayName: "Claude",
            status: "error",
            planLabel: null,
            windows: [],
            error: "Claude auth expired",
          },
          {
            providerId: "codex",
            displayName: "Codex",
            status: "available",
            planLabel: "Pro 20x",
            windows: [{ id: "weekly", label: "Weekly", usedPct: 71 }],
          },
        ],
      },
    ]);

    await gotoAppShell(page);
    await openSettings(page);
    await openSettingsHostSection(page, serverId, "usage");

    const card = page.getByTestId("usage-card");
    await expect(card).toBeVisible({ timeout: 10_000 });
    await openUsageAccounts(card);
    await expect(card.getByText("Error", { exact: true })).toBeVisible();
    await expect(card.getByText("Claude auth expired", { exact: true })).toBeVisible();
    // Several places inside the Codex group name the provider; keep the row that must survive.
    const codex = card.getByTestId("usage-provider-codex");
    await expect(codex).toBeVisible();
    await expect(codex).toContainText("Codex");
    await expect(codex).toContainText("71%");
  });
});
