import { expect, test, type Page } from "../support/fixtures";
import { expectComposerVisible } from "../support/helpers/composer";
import {
  closeContextWindowSheet,
  contextWindowDetails,
  saveContextOnlyIndicator,
} from "../support/helpers/context-window";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { installProviderUsageFixture } from "../support/helpers/provider-usage";

const MOBILE_VIEWPORT = { width: 390, height: 844 };

async function openMockAgent(page: Page) {
  await page.setViewportSize(MOBILE_VIEWPORT);
  // These cases cover usage loaded when the details open, so they start from "context only".
  await saveContextOnlyIndicator(page);
  const session = await seedMockAgentWorkspace({
    repoPrefix: "provider-usage-tooltip-",
    title: "Provider usage tooltip e2e",
    initialPrompt: "emit 1 coalesced agent stream update for provider usage tooltip.",
  });
  await openAgentRoute(page, session);
  await expectComposerVisible(page);
  await expect(page.getByTestId("context-window-meter")).toBeVisible({ timeout: 30_000 });
  return session;
}

/** A phone opens the meter's details in a sheet, so press it rather than hovering. */
async function openContextWindowDetails(page: Page) {
  await page.getByTestId("context-window-meter").click();
  const details = contextWindowDetails(page);
  await expect(details).toBeVisible();
  return details;
}

test.describe("provider usage tooltip", () => {
  test("fetches usage when the context tooltip opens and renders the active provider", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const usageFixture = await installProviderUsageFixture(page, [
      {
        fetchedAt: "2026-06-19T00:00:00.000Z",
        providers: [
          {
            providerId: "mock",
            displayName: "Mock provider",
            status: "available",
            planLabel: "Test plan",
            windows: [
              {
                id: "session",
                label: "Session",
                usedPct: 42,
                remainingPct: 58,
                resetsAt: "2026-06-19T05:00:00.000Z",
              },
            ],
          },
        ],
      },
    ]);
    const session = await openMockAgent(page);
    try {
      // Only the details fetch agent usage; host surfaces may have asked for their own reports.
      expect(usageFixture.agentRequestCount()).toBe(0);

      const details = await openContextWindowDetails(page);
      await usageFixture.waitForAgentRequestCount(1);

      await expect(details.getByText("Mock provider", { exact: true })).toBeVisible({
        timeout: 10_000,
      });
      await expect(details.getByText("Test plan")).toBeVisible();
      await expect(details.getByText("Session", { exact: true })).toBeVisible();
      await expect(details.getByText("42%")).toBeVisible();
    } finally {
      await session.cleanup();
    }
  });

  test("refreshes usage again each time the tooltip is shown", async ({ page }) => {
    test.setTimeout(180_000);
    const usageFixture = await installProviderUsageFixture(page, [
      {
        fetchedAt: "2026-06-19T00:00:00.000Z",
        providers: [
          {
            providerId: "mock",
            displayName: "Mock provider",
            status: "available",
            planLabel: "Test plan",
            windows: [{ id: "session", label: "Session", usedPct: 41 }],
          },
        ],
      },
      {
        fetchedAt: "2026-06-19T00:01:00.000Z",
        providers: [
          {
            providerId: "mock",
            displayName: "Mock provider",
            status: "available",
            planLabel: "Test plan",
            windows: [{ id: "session", label: "Session", usedPct: 64 }],
          },
        ],
      },
    ]);
    const session = await openMockAgent(page);
    try {
      const firstBefore = usageFixture.agentRequestCount();
      const first = await openContextWindowDetails(page);
      await usageFixture.waitForAgentRequestCount(firstBefore + 1);
      await expect(first.getByText("41%")).toBeVisible({ timeout: 10_000 });

      await closeContextWindowSheet(page);
      await expect(contextWindowDetails(page)).toHaveCount(0);

      // Each open asks the host again instead of reusing the first answer.
      const secondBefore = usageFixture.agentRequestCount();
      const second = await openContextWindowDetails(page);
      await usageFixture.waitForAgentRequestCount(secondBefore + 1);
      expect(usageFixture.agentRequestCount()).toBe(secondBefore + 1);
      await expect(second.getByText("64%")).toBeVisible();
    } finally {
      await session.cleanup();
    }
  });
});
