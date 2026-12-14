import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { composerLocator, expectComposerVisible } from "../support/helpers/composer";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { openModelPicker } from "../support/helpers/agent-profiles";
import { installUsageReportsFixture } from "../support/helpers/usage-reports";
import type { UsageReportEntry } from "@getpaseo/protocol/messages";

function ringUsedPercent(indicator: Element): number | null {
  const progress = indicator.querySelectorAll("circle")[1];
  if (!progress) return null;
  const circumference = Number(progress.getAttribute("stroke-dasharray"));
  return (1 - Number(progress.getAttribute("stroke-dashoffset")) / circumference) * 100;
}

async function openUsageDetails(page: Page, compact = false) {
  const trigger = page.getByTestId("context-window-meter");
  if (compact) await trigger.click();
  else await trigger.hover();
  const details = page.getByRole("dialog", { name: "Context window", exact: true });
  await expect(details).toBeVisible();
  if (!compact) await details.hover();
  return details;
}

function toolbarGlyphCenters(composer: Element) {
  const attach = composer.querySelector('[data-testid="message-input-attach-button"]');
  // Climb past the attach button's own wrappers to the left group, the first
  // ancestor holding another glyph; its parent also holds context, voice and Send.
  // The compact context circle keeps its input slot.
  let group = attach;
  while (group && group.querySelectorAll("svg").length < 2) group = group.parentElement;
  return Array.from(group?.parentElement?.querySelectorAll("svg") ?? [])
    .filter((glyph) => glyph.getClientRects().length > 0 && !glyph.closest('[role="radio"]'))
    .map((glyph) => {
      const bounds = glyph.getBoundingClientRect();
      return bounds.top + bounds.height / 2;
    });
}

// The balance row's label, value and meter share the value label's grandparent.
function creditsBalance(card: Locator): Locator {
  return card.getByTestId("provider-usage-balance-credits-value").locator("xpath=../..");
}

async function isUsageCardSettled(element: Element): Promise<boolean> {
  const sample = () => {
    const rect = element.getBoundingClientRect();
    let settled =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.left >= 0 &&
      rect.top >= 0 &&
      rect.right <= window.innerWidth &&
      rect.bottom <= window.innerHeight;
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (
        Number(getComputedStyle(node).opacity) < 1 ||
        node
          .getAnimations()
          .some((animation) => animation.pending || animation.playState === "running")
      )
        settled = false;
    }
    return { settled, bounds: [rect.x, rect.y, rect.width, rect.height] };
  };
  const before = sample();
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  const after = sample();
  return (
    before.settled &&
    after.settled &&
    before.bounds.every((value, index) => Math.abs(value - after.bounds[index]) < 0.1)
  );
}

function report(
  id: string,
  label: string,
  usedPct: number,
  credits = 250,
  weeklyPct = 12,
): UsageReportEntry {
  return {
    id,
    sourceId: "codex",
    sourceLabel: "Codex",
    account: { label },
    fetchedAt: new Date().toISOString(),
    report: {
      status: "available",
      planLabel: "Pro",
      windows: [
        { id: "session", label: "Session", usedPct, summary: true },
        { id: "weekly", label: "Weekly", usedPct: weeklyPct },
        { id: "code_review", label: "Code review", usedPct: 8 },
      ],
      balances: [{ id: "credits", label: "Credits", remaining: credits, unit: "credits" }],
    },
  };
}

for (const width of [1280, 390]) {
  test(`task limits save, survive a reload and clear from context details at ${width}px`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(150_000);
    const compact = width === 390;
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((light) => {
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ theme: light ? "light" : "dark" }),
      );
    }, compact);
    await installUsageReportsFixture(page, {
      agentReportIds: ["codex:active-key"],
      lists: [[report("codex:active-key", "Selected account", 42)]],
    });
    const session = await seedMockAgentWorkspace({
      repoPrefix: "task-limits-",
      title: "Task limits in context details",
      initialPrompt: "emit 32000 byte file agent stream payload",
    });
    const openLimits = async () => {
      const details = await openUsageDetails(page, compact);
      const limits = details.getByTestId("task-limits");
      return {
        details,
        disclosure: limits.getByRole("button", { name: /^Task limits\./ }),
        seconds: limits.getByRole("textbox", { name: "Task running time in seconds" }),
        warning: limits.getByRole("textbox", { name: "Cost warning in USD" }),
        save: limits.getByRole("button", { name: "Save task limits", exact: true }),
      };
    };
    const capture = async (name: string, details: Locator, open = false) => {
      const limits = details.getByTestId("task-limits");
      // An open card can be taller than a phone, so show that its Save action can be reached.
      const target = open
        ? limits.getByRole("button", { name: "Save task limits", exact: true })
        : limits;
      if (open) await target.scrollIntoViewIfNeeded();
      await expect.poll(() => target.evaluate(isUsageCardSettled)).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath(`task-limits-${compact ? "compact" : "desktop"}-${name}.png`),
        animations: "disabled",
      });
    };
    const off = "Task limits. Running time Off, cost stop Off, cost warning Off";
    const saved = "Task limits. Running time 600 s, cost stop Off, cost warning $5";
    try {
      await openAgentRoute(page, session);
      await expectComposerVisible(page);
      const draft = "Preserve this unsent draft while setting task limits.";
      await composerLocator(page).fill(draft);

      let view = await openLimits();
      await expect(view.disclosure).toHaveAccessibleName(off);
      await expect(view.details).not.toContainText(/Task usage|Latest reported cost|helpers/);
      await capture("empty-closed", view.details);
      await view.disclosure.click();
      await expect(view.seconds).toBeEditable();
      await expect(view.seconds).toHaveValue("");
      await capture("empty-open", view.details, true);
      await view.seconds.fill("600");
      await view.warning.fill("5");
      await view.save.click();
      await expect(view.disclosure).toHaveAccessibleName(saved);
      await capture("limits-open", view.details, true);
      await view.disclosure.click();
      await expect(view.seconds).toBeHidden();
      await capture("limits-closed", view.details);
      await expect(composerLocator(page)).toHaveValue(draft);

      await page.reload({ waitUntil: "domcontentloaded" });
      await expectComposerVisible(page);
      view = await openLimits();
      await expect(view.disclosure).toHaveAccessibleName(saved);
      await view.disclosure.click();
      await expect(view.seconds).toHaveValue("600");
      await view.seconds.fill("");
      await view.warning.fill("");
      await view.save.click();
      await expect(view.disclosure).toHaveAccessibleName(off);
      const refresh = view.details.getByRole("button", { name: "Refresh Codex", exact: true });
      await refresh.scrollIntoViewIfNeeded();
      await refresh.click();
      await expect(view.details).toBeVisible();
    } finally {
      await session.cleanup();
    }
  });
}

for (const width of [1280, 390])
  test(`context menu shows and refreshes the active key at ${width}px`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((compact) => {
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({
          theme: compact ? "light" : "dark",
          ...(compact ? { uiBaseFontSize: 21 } : {}),
          usage: { displayAs: "remaining", pins: [] },
        }),
      );
    }, width === 390);
    const usage = await installUsageReportsFixture(page, {
      providerEntries: [
        {
          provider: "mock",
          enabled: true,
          status: "ready",
          models: [
            {
              id: "e2e-fast-stream",
              provider: "mock",
              label: "Automatic · Example account with a long name · Extended reasoning model",
            },
          ],
        },
      ],
      agentReportIds: ["codex:active-key"],
      lists: [
        ({ forceRefresh }) => [
          report("codex:default-key", "Unrelated default account", 99, 999, 99),
          report(
            "codex:active-key",
            "Exampleaccount1",
            forceRefresh ? 64 : 42,
            forceRefresh ? 180 : 250,
            forceRefresh ? 24 : 12,
          ),
        ],
      ],
    });
    const session = await seedMockAgentWorkspace({
      repoPrefix: "usage-composer-",
      title: "Active key usage",
      initialPrompt: "emit 32000 byte file agent stream payload",
    });
    try {
      await openAgentRoute(page, session);
      await expectComposerVisible(page);
      const pill = page.getByTestId("usage-composer-pill");
      await expect(pill).toBeVisible();
      await expect(pill).toHaveText("12%");
      await expect(page.getByTestId("context-window-meter")).toHaveAttribute(
        "aria-label",
        "Context window 25% used. Weekly account AI usage: 12% used",
      );
      await expect(pill.locator("svg")).toHaveCount(1);
      await expect.poll(() => pill.evaluate(ringUsedPercent)).toBeCloseTo(25, 1);
      const draft = "Keep this unsent draft while opening context and usage.";
      const input = composerLocator(page);
      await input.fill(draft);
      const composer = page.getByTestId("message-input-root").filter({ visible: true }).first();
      const attach = composer.getByTestId("message-input-attach-button");
      for (const viewportWidth of [1280, 1000, 720, 390, 320]) {
        await page.setViewportSize({ width: viewportWidth, height: 900 });
        await expect(attach).toBeVisible();
        await expect(input).toHaveValue(draft);
        await expect(pill).toHaveText("12%");
        await expect(pill.locator("svg")).toHaveAttribute("width", "32");
        await input.focus();
        await expect.poll(() => composer.evaluate(isUsageCardSettled)).toBe(true);
        await composer.screenshot({
          path: testInfo.outputPath(`composer-crop-${width}-${viewportWidth}.png`),
        });
        await expect
          .poll(
            async () => {
              const centers = await composer.evaluate(toolbarGlyphCenters);
              return centers.length >= 4 ? Math.max(...centers) - Math.min(...centers) : Infinity;
            },
            { message: `Composer toolbar icons share one row at ${viewportWidth}px` },
          )
          .toBeLessThanOrEqual(1);
        await expect(attach.locator("svg")).toHaveCount(1);
        await page.screenshot({
          path: testInfo.outputPath(`composer-${width}-${viewportWidth}.png`),
        });
      }
      await page.setViewportSize({ width, height: 900 });
      expect(usage.agentRequests().length).toBeGreaterThan(0);
      expect(usage.agentRequests().every((request) => request.agentId === session.agentId)).toBe(
        true,
      );
      await openUsageDetails(page, width === 390);
      const card = page.getByTestId("usage-report-codex:active-key");
      await expect(card).toBeVisible();
      expect(usage.listRequests().some((request) => request.agentId === session.agentId)).toBe(
        true,
      );
      expect(usage.agentRequests().every((request) => request.agentId === session.agentId)).toBe(
        true,
      );
      await expect(card.getByText("Exampleaccount1", { exact: true })).toBeVisible();
      await expect(input).toHaveValue(draft);
      await expect(page.getByTestId("usage-report-codex:default-key")).toHaveCount(0);
      await expect(card.getByText(/^58%/)).toBeVisible();
      await expect(card.getByText("Code review", { exact: true })).toBeVisible();
      const credits = creditsBalance(card);
      await expect(credits.getByText("Credits", { exact: true })).toBeVisible();
      await expect(credits.getByText("250 left", { exact: true })).toBeVisible();
      await expect(credits.getByRole("progressbar")).toHaveCount(0);
      await expect(card.getByText("999 left", { exact: true })).toHaveCount(0);
      const popover = page.getByRole("dialog", { name: "Context window", exact: true });
      const contextSection = popover.getByTestId("context-window-summary");
      const usageSection = popover.getByTestId("context-window-usage");
      await expect(contextSection.getByText("25% used", { exact: true })).toBeVisible();
      await expect(contextSection.getByText("32k / 128k tokens", { exact: true })).toBeVisible();
      await expect(contextSection).not.toContainText(/weekly|Task limits|cost|Exampleaccount1/i);
      await expect(usageSection.getByText("Usage", { exact: true })).toBeVisible();
      await expect(usageSection.getByText("12% weekly", { exact: true })).toHaveCount(0);
      await expect(usageSection.getByRole("button", { name: /^Task limits\./ })).toBeVisible();
      await expect(usageSection.getByTestId("usage-report-codex:active-key")).toBeVisible();
      await expect(usageSection).not.toContainText(/25% used|32k \/ 128k tokens/);
      const contextBar = popover.getByRole("progressbar", { name: "Context window" });
      await expect(contextBar).toHaveAttribute("aria-valuenow", "25");
      await expect(contextBar).toHaveAttribute("aria-valuetext", "25% used, 32k / 128k tokens");
      await expect(contextBar).toHaveAttribute("aria-valuemin", "0");
      await expect(contextBar).toHaveAttribute("aria-valuemax", "100");
      // Context controls and Task limits sit above the card, so on a phone with large text its
      // last row starts below the fold. It must fit across and be reachable by scrolling.
      const cardBounds = (await card.boundingBox())!;
      expect(cardBounds.x).toBeGreaterThanOrEqual(0);
      expect(cardBounds.x + cardBounds.width).toBeLessThanOrEqual(width);
      if (width === 390) {
        // A wheel scroll moves only what a person could scroll.
        await page.mouse.move(width / 2, 600);
        await page.mouse.wheel(0, 600);
      }
      await expect(credits).toBeInViewport({ ratio: 1 });
      await expect.poll(() => card.evaluate(isUsageCardSettled)).toBe(true);
      const fillRatio = await contextBar.evaluate((track) => {
        const fill = track.firstElementChild!;
        return fill.getBoundingClientRect().width / track.getBoundingClientRect().width;
      });
      expect(fillRatio).toBeCloseTo(0.25, 2);
      await page.screenshot({
        path: testInfo.outputPath(`panel-verified-${width}.png`),
      });
      if (width === 1280) {
        const panelBounds = await popover.boundingBox();
        if (!panelBounds) throw new Error("Usage panel has no visible bounds");
        const x = Math.max(0, panelBounds.x - 24);
        const y = Math.max(0, panelBounds.y - 24);
        await page.screenshot({
          path: testInfo.outputPath("desktop-panel-verified.png"),
          clip: { x, y, width: Math.min(width - x, panelBounds.width + 48), height: 900 - y },
        });
      }
      await card.getByRole("button", { name: "Refresh Codex", exact: true }).click();
      await expect(card.getByText(/^36%/)).toBeVisible();
      await expect(credits.getByText("180 left", { exact: true })).toBeVisible();
      await expect(pill).toHaveText("24%");
      await expect(usageSection.getByText("24% weekly", { exact: true })).toHaveCount(0);
      await expect(contextSection.getByText("25% used", { exact: true })).toBeVisible();
      await expect.poll(() => pill.evaluate(ringUsedPercent)).toBeCloseTo(25, 1);
      expect(usage.listRequests().filter((request) => request.forceRefresh)).toEqual([
        { forceRefresh: true, reportIds: undefined, agentId: session.agentId },
      ]);
    } finally {
      await session.cleanup();
    }
  });

for (const width of [1280, 390]) {
  test(`Appearance switches and remembers composer tracking at ${width}px`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      if (!localStorage.getItem("@paseo:app-settings")) {
        localStorage.setItem("@paseo:app-settings", JSON.stringify({ theme: "dark" }));
      }
    });
    await installUsageReportsFixture(page, {
      agentReportIds: ["codex:active-key"],
      lists: [
        [report("codex:active-key", "Selected account with a long readable name", 42, 250, 100)],
      ],
    });
    const session = await seedMockAgentWorkspace({
      repoPrefix: "usage-composer-tracking-",
      title: "Context and weekly usage tracking",
      initialPrompt: "emit 32000 byte file agent stream payload",
    });
    try {
      await openAgentRoute(page, session);
      await expectComposerVisible(page);
      const pill = page.getByTestId("usage-composer-pill");
      const draft = "Keep this draft while changing the indicator tracking preference.";
      await composerLocator(page).fill(draft);
      await expect(pill).toHaveText("100%");
      await expect.poll(() => pill.evaluate(ringUsedPercent)).toBeCloseTo(25, 1);

      for (const [previous, label, mode, text, ring] of [
        ["Context & usage", "Context", "context", "25%", 25],
        ["Context", "Usage", "usage", "100%", 100],
        ["Usage", "Context & usage", "context-and-usage", "100%", 25],
      ] as const) {
        await page.goto("/settings/appearance");
        const section = page.getByTestId("settings-appearance-indicator");
        await expect(section).toBeVisible();
        await section.getByLabel(`Tracks: ${previous}`, { exact: true }).click();
        await page.getByRole("menuitem", { name: label, exact: true }).click();
        await expect(section.getByLabel(`Tracks: ${label}`, { exact: true })).toBeVisible();
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                JSON.parse(localStorage.getItem("@paseo:app-settings") ?? "{}")
                  .composerIndicatorMode,
            ),
          )
          .toBe(mode);
        await openAgentRoute(page, session);
        await expectComposerVisible(page);
        await expect(pill).toHaveText(text);
        await expect.poll(() => pill.evaluate(ringUsedPercent)).toBeCloseTo(ring, 1);
        await expect(composerLocator(page)).toHaveValue(draft);
        await page.reload({ waitUntil: "domcontentloaded" });
        await expectComposerVisible(page);
        await expect(pill).toHaveText(text);
        await expect.poll(() => pill.evaluate(ringUsedPercent)).toBeCloseTo(ring, 1);
      }
      await page
        .getByTestId("message-input-root")
        .filter({ visible: true })
        .first()
        .screenshot({
          path: testInfo.outputPath(`tracking-${width}.png`),
        });
    } finally {
      await session.cleanup();
    }
  });
}

test("a computer that does not advertise agent scope still shows the agent's account", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem(
      "@paseo:app-settings",
      JSON.stringify({ theme: "dark", usage: { displayAs: "remaining", pins: [] } }),
    );
  });
  // Released computers answer for the agent's account without advertising that they do.
  const usage = await installUsageReportsFixture(page, {
    usageAgentScope: false,
    agentReportIds: ["codex:active-key"],
    lists: [
      () => [
        report("codex:default-key", "Unrelated default account", 99, 999, 99),
        report("codex:active-key", "Exampleaccount1", 42, 250),
      ],
    ],
  });
  const session = await seedMockAgentWorkspace({
    repoPrefix: "usage-composer-legacy-host-",
    title: "Legacy host agent usage",
    initialPrompt: "emit 32000 byte file agent stream payload",
  });
  try {
    await openAgentRoute(page, session);
    await expectComposerVisible(page);
    const pill = page.getByTestId("usage-composer-pill");
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText("12%");
    await openUsageDetails(page);
    await expect(page.getByTestId("usage-report-codex:active-key").getByText(/^58%/)).toBeVisible();
    await expect(page.getByTestId("usage-report-codex:default-key")).toHaveCount(0);
    // The app asks by agent id; it does not resolve a report id first.
    expect(usage.listRequests().some((request) => request.agentId === session.agentId)).toBe(true);
    expect(usage.listRequests().some((request) => request.reportIds !== undefined)).toBe(false);
  } finally {
    await session.cleanup();
  }
});

test("the model picker says when a model is back and how much its connection used", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const backAt = new Date(Date.now() + 2 * 3_600_000).toISOString();
  const usage = await installUsageReportsFixture(page, {
    lists: [[]],
    routingConnections: [
      { providerId: "mock", usedPct: 87, backAt: null },
      { providerId: "mock", modelId: "ten-second-stream", usedPct: null, backAt },
    ],
  });
  const session = await seedMockAgentWorkspace({
    repoPrefix: "usage-composer-back-at-",
    title: "Back at in the picker",
    initialPrompt: "emit 1 coalesced agent stream update",
  });
  try {
    await openAgentRoute(page, session);
    await expectComposerVisible(page);
    await openModelPicker(page);
    const picker = page.getByTestId("combobox-desktop-container");
    // The model the provider reported a limit for says when it is back; the others do not.
    const limited = picker.getByTestId("model-row-mock-ten-second-stream");
    // The app names a clock time today, and adds the weekday once the reset is after
    // midnight. Compute the exact wording in the same browser clock and locale the app
    // uses, so the assertion holds whatever hour of the day the suite runs.
    const expectedBackAt = await page.evaluate((iso) => {
      const at = new Date(iso);
      const now = new Date();
      const resolved = new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }).resolvedOptions();
      const time = new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit",
        hourCycle: resolved.hourCycle,
      }).format(at);
      const sameDay = now.toDateString() === at.toDateString();
      // The app names the weekday in its own language, which defaults to English.
      const weekday = at.toLocaleDateString("en", { weekday: "short" });
      return sameDay ? `Back at ${time}` : `Back at ${weekday} ${time}`;
    }, backAt);
    await expect(limited).toContainText(expectedBackAt);
    await expect(
      picker.locator('[data-testid^="model-row-mock-"]').filter({ hasText: "Back at" }),
    ).toHaveCount(1);
    // The connection's other models show the connection's own share.
    const other = picker.getByTestId("model-row-mock-one-minute-stream");
    await expect(other).toContainText("87% used");
    await expect(other).not.toContainText("Back at");
    // Both lines come from the recorded reading; nothing forced a refresh.
    expect(usage.listRequests().every((request) => request.forceRefresh === false)).toBe(true);
  } finally {
    await session.cleanup();
  }
});

test("a conversation without a report never displays another account's quota", async ({ page }) => {
  test.setTimeout(120_000);
  await installUsageReportsFixture(page, {
    agentReportIds: [null],
    lists: [[report("codex:default-key", "Unrelated default account", 99, 250, 99)]],
  });
  const session = await seedMockAgentWorkspace({
    repoPrefix: "usage-composer-unavailable-",
    title: "No exact account report",
    initialPrompt: "emit 1 coalesced agent stream update",
  });
  try {
    await openAgentRoute(page, session);
    await expectComposerVisible(page);
    const pill = page.getByTestId("usage-composer-pill");
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText("—");
    await openUsageDetails(page);
    await expect(page.getByRole("progressbar", { name: "Context window" })).toBeVisible();
    await expect(page.getByTestId("usage-report-codex:default-key")).toHaveCount(0);
    await expect(page.getByTestId("provider-usage-balance-credits-value")).toHaveCount(0);
  } finally {
    await session.cleanup();
  }
});

test("failed active-key refresh retains the cached report and recovers", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem(
      "@paseo:app-settings",
      JSON.stringify({ theme: "dark", usage: { displayAs: "remaining", pins: [] } }),
    );
  });
  const reportId = "codex:active-key";
  const cached = {
    ...report(reportId, "Exampleaccount1", 42),
    fetchedAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
  };
  let refreshAttempts = 0;
  const usage = await installUsageReportsFixture(page, {
    agentReportIds: [reportId],
    lists: [
      ({ forceRefresh }) => {
        if (!forceRefresh) return [cached];
        refreshAttempts += 1;
        return refreshAttempts === 1
          ? { error: "Usage source timed out" }
          : [report(reportId, "Exampleaccount1", 64, 180)];
      },
    ],
  });
  const session = await seedMockAgentWorkspace({
    repoPrefix: "usage-composer-retry-",
    title: "Active key refresh recovery",
    initialPrompt: "emit 1 coalesced agent stream update",
  });
  try {
    await openAgentRoute(page, session);
    await expectComposerVisible(page);
    const pill = page.getByTestId("usage-composer-pill");
    await expect(pill).toHaveText("12%");
    expect(usage.agentRequests().length).toBeGreaterThan(0);
    expect(usage.agentRequests().every((request) => request.agentId === session.agentId)).toBe(
      true,
    );
    await openUsageDetails(page);
    const card = page.getByTestId("usage-report-codex:active-key");
    await expect(card.getByText("Exampleaccount1", { exact: true })).toBeVisible();
    await expect(card.getByText("Pro", { exact: true })).toBeVisible();
    await expect(card.getByText(/^58%/)).toBeVisible();
    const credits = card.getByTestId("provider-usage-balance-credits-value");
    await expect(credits).toHaveText("250 left");
    expect(usage.agentRequests().every((request) => request.agentId === session.agentId)).toBe(
      true,
    );
    const refresh = card.getByRole("button", { name: "Refresh Codex", exact: true });
    await refresh.hover();
    await expect(page.getByTestId("usage-freshness-tooltip")).toHaveText("Updated 2h ago");
    await expect(card.getByTestId("usage-freshness")).toHaveCount(0);

    await refresh.click();
    await expect(card.getByTestId("usage-refresh-error")).toHaveText("Unable to refresh usage");
    await expect(card.getByText(/^58%/)).toBeVisible();
    await expect(credits).toHaveText("250 left");
    await expect(pill).toHaveText("12%");
    await expect(refresh).toBeEnabled();

    await refresh.click();
    await expect(card.getByText(/^36%/)).toBeVisible();
    await expect(credits).toHaveText("180 left");
    await expect(pill).toHaveText("12%");
    await expect(card.getByTestId("usage-refresh-error")).toHaveCount(0);
    await expect(refresh).toBeEnabled();
    expect(usage.listRequests().filter((request) => request.forceRefresh)).toEqual([
      { forceRefresh: true, reportIds: undefined, agentId: session.agentId },
      { forceRefresh: true, reportIds: undefined, agentId: session.agentId },
    ]);
    await card.getByText("Exampleaccount1", { exact: true }).hover();
    await refresh.hover();
    await expect(page.getByTestId("usage-freshness-tooltip")).toHaveText("Updated just now");
  } finally {
    await session.cleanup();
  }
});
