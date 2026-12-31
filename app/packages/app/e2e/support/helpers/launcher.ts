// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, type Locator, type Page } from "@playwright/test";
import { buildHostWorkspaceRoute } from "../../../src/utils/host-routes";
import { createTempGitRepo } from "./workspace";
import { getServerId } from "./server-id";
import { createAgentTabFromMenu } from "./workspace-tabs";

// ─── Navigation ────────────────────────────────────────────────────────────

/** Navigate to a workspace and wait for the tab bar to appear. */
export async function gotoWorkspace(page: Page, workspaceId: string): Promise<void> {
  const route = buildHostWorkspaceRoute(getServerId(), workspaceId);
  await page.goto(route);
  await waitForTabBar(page);
}

// ─── Tab bar queries ───────────────────────────────────────────────────────

/** Wait for the workspace tab bar, which a compact layout draws as its tab switcher. */
export async function waitForTabBar(page: Page): Promise<void> {
  await expect(
    page
      .getByTestId("workspace-tabs-row")
      .or(page.getByTestId("workspace-tab-switcher-trigger"))
      .filter({ visible: true })
      .first(),
  ).toBeVisible({
    timeout: 30_000,
  });
}

/** Return all tab test IDs currently in the tab bar. */
export async function getTabTestIds(page: Page): Promise<string[]> {
  const tabs = page
    .locator('[data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-context-"])')
    .filter({ visible: true });
  const count = await tabs.count();
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const testId = await tabs.nth(i).getAttribute("data-testid");
    if (testId) ids.push(testId);
  }
  return ids;
}

/** Return the number of tabs matching a kind prefix (e.g. "launcher", "draft", "terminal", "agent"). */
export async function countTabsOfKind(page: Page, kind: string): Promise<number> {
  const ids = await getTabTestIds(page);
  return ids.filter((id) => id.includes(kind)).length;
}

/** Return the currently active tab's test ID (the one with aria-selected or focus styling). */
export async function getActiveTabTestId(page: Page): Promise<string | null> {
  // Active tab has the focused highlight — check for the aria-selected or data-active attribute
  const activeTab = page
    .locator(
      '[data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-context-"])[aria-selected="true"]',
    )
    .filter({ visible: true })
    .first();
  if (await activeTab.isVisible().catch(() => false)) {
    return activeTab.getAttribute("data-testid");
  }
  // Fallback: the tab with focused styling
  return null;
}

// ─── Tab actions ───────────────────────────────────────────────────────────

/** Press Cmd+T (macOS) or Ctrl+T (Linux/Windows) to create a New tab in the focused pane. */
export async function pressNewTabShortcut(page: Page): Promise<void> {
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${modifier}+t`);
}

export async function openNewTabMenuWithShortcut(page: Page): Promise<void> {
  await pressNewTabShortcut(page);
  await expect(page.getByTestId("workspace-new-tab-panel").filter({ visible: true })).toBeVisible();
}

export async function pressDirectNewTabShortcut(page: Page, key: string): Promise<void> {
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${modifier}+Shift+${key}`);
}

// ─── Tab bar assertions ───────────────────────────────────────────────────

/** Assert the New tab button is visible in the tab bar. */
export async function assertNewTabMenuTriggerVisible(page: Page): Promise<void> {
  await expect(
    page.getByTestId("workspace-new-tab-button").filter({ visible: true }).first(),
  ).toBeVisible();
}

// ─── Tab creation actions ─────────────────────────────────────────────────

/** Choose Agent from the pane-local `+` menu. */
export async function clickNewChat(page: Page): Promise<void> {
  await createAgentTabFromMenu(page);
}

/** Open the New tab menu and return its Agent item, for callers that time the click. */
export async function openNewAgentMenuItem(page: Page): Promise<Locator> {
  const trigger = page.getByTestId("workspace-new-tab-button").filter({ visible: true }).first();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();
  const item = page.getByTestId("workspace-new-tab-menu-agent").filter({ visible: true }).first();
  await expect(item).toBeVisible({ timeout: 10_000 });
  return item;
}

/** Choose Terminal from the pane-local `+` menu. */
export async function clickNewTerminal(page: Page): Promise<void> {
  const item = await openNewTerminalMenuItem(page);
  await item.click();
}

/** Open the New tab menu and return its Terminal item, for callers that time the click. */
export async function openNewTerminalMenuItem(page: Page): Promise<Locator> {
  const trigger = page.getByTestId("workspace-new-tab-button").filter({ visible: true }).first();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();
  const item = page
    .getByTestId("workspace-new-tab-menu-terminal")
    .filter({ visible: true })
    .first();
  await expect(item).toBeVisible({ timeout: 10_000 });
  return item;
}

// ─── Tab title assertions ──────────────────────────────────────────────────

/** Wait for any tab in the bar to display the given title text. */
export async function waitForTabWithTitle(
  page: Page,
  title: string | RegExp,
  timeout = 30_000,
): Promise<void> {
  const matcher = typeof title === "string" ? new RegExp(title, "i") : title;
  await expect(
    page
      .locator('[data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-context-"])')
      .filter({ hasText: matcher })
      .filter({ visible: true })
      .first(),
  ).toBeVisible({ timeout });
}

// ─── No-flash measurement ──────────────────────────────────────────────────

/**
 * Milliseconds from a click reaching the page to the result being on screen. Both ends are read in
 * the page, so the budget leaves out Playwright's wait to click and its polling back-off, which
 * alone can add a second on a loaded runner.
 */
export async function measureTileTransition(
  page: Page,
  target: Locator,
  resultSelector: string,
  timeout = 5_000,
): Promise<number> {
  const measurement = await page.evaluateHandle(
    ({ selector, limit }) => ({
      elapsed: new Promise<number>((resolve, reject) => {
        const onClick = (click: Event) => {
          const check = () => {
            const shown = Array.from(document.querySelectorAll(selector)).some(
              (element) =>
                element.getClientRects().length > 0 &&
                element.checkVisibility({ visibilityProperty: true }),
            );
            const elapsed = performance.now() - click.timeStamp;
            if (shown) resolve(elapsed);
            else if (elapsed > limit) reject(new Error(`${selector} not shown in ${limit} ms`));
            else requestAnimationFrame(check);
          };
          requestAnimationFrame(check);
        };
        document.addEventListener("click", onClick, { capture: true, once: true });
      }),
    }),
    { selector: resultSelector, limit: timeout },
  );
  await target.click();
  return measurement.evaluate(({ elapsed }) => elapsed);
}

/**
 * Sample tab IDs at high frequency across a transition to detect blank/intermediate states.
 * Returns all unique snapshots observed.
 */
export async function sampleTabsDuringTransition(
  page: Page,
  action: () => Promise<void>,
  durationMs = 2_000,
): Promise<Array<Array<{ id: string; width: number }>>> {
  await page.evaluate((duration) => {
    const scope = globalThis as typeof globalThis & {
      __paseoTabTrackFrames?: Array<Array<{ id: string; width: number }>>;
    };
    scope.__paseoTabTrackFrames = [];
    const startedAt = performance.now();
    function sample() {
      const tabs = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[data-testid^="workspace-tab-"][role="button"][aria-selected]',
        ),
      ).filter((element) => element.getClientRects().length > 0);
      scope.__paseoTabTrackFrames?.push(
        tabs.map((element) => ({
          id: element.getAttribute("data-testid") ?? "",
          width: Math.round(element.getBoundingClientRect().width),
        })),
      );
      if (performance.now() - startedAt < duration) {
        requestAnimationFrame(sample);
      }
    }
    // Establish the known-good pre-action state synchronously. Starting on the
    // next animation frame lets the action race the first sample, which can
    // misclassify a not-yet-painted test harness frame as a transition blank.
    sample();
  }, durationMs);
  await action();
  await page.waitForTimeout(durationMs + 100);
  return page.evaluate(() => {
    const scope = globalThis as typeof globalThis & {
      __paseoTabTrackFrames?: Array<Array<{ id: string; width: number }>>;
    };
    return scope.__paseoTabTrackFrames ?? [];
  });
}

export async function expectTabTitleFits(
  page: Page,
  title: string,
  widthRange: { min: number; max: number },
): Promise<void> {
  const tab = page
    .locator('[data-testid^="workspace-tab-"]:not([data-testid^="workspace-tab-context-"])')
    .filter({ hasText: title })
    .filter({ visible: true })
    .last();
  await expect(tab).toContainText(title);
  const tabWidth = await tab.evaluate((element) => element.getBoundingClientRect().width);
  expect(tabWidth).toBeGreaterThanOrEqual(widthRange.min);
  expect(tabWidth).toBeLessThanOrEqual(widthRange.max);
  const label = tab.getByText(title, { exact: true });
  await expect(label).toBeVisible();
  const labelFits = await label.evaluate((element) => element.scrollWidth <= element.clientWidth);
  expect(labelFits).toBe(true);
}

export function terminalSurfaceLocator(page: Page) {
  return page.locator('[data-testid="terminal-surface"]').filter({ visible: true }).first();
}

export async function expectAgentTabActive(page: Page, agentId: string): Promise<void> {
  const tabTestId = `workspace-tab-agent_${agentId}`;
  await expect(page.getByTestId(tabTestId).filter({ visible: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // The strip can remount between the two reads, so wait for the first selected tab to be this one.
  await expect.poll(() => getActiveTabTestId(page)).toBe(tabTestId);
}

// ─── Workspace setup ───────────────────────────────────────────────────────

/** Create a temp git repo and return its path with a cleanup function. */
export async function createWorkspace(
  prefix = "launcher-e2e-",
): ReturnType<typeof createTempGitRepo> {
  return createTempGitRepo(prefix);
}
