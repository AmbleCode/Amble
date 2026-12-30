// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { openSettings } from "./app";
import { clickSettingsBackToWorkspace, openSettingsSection } from "./settings";

const APP_SETTINGS_KEY = "@amble:app-settings";

/** Persisted nav key -> the testID the app shell renders that item with. */
const SHELL_ROW_TEST_IDS = {
  search: "sidebar-search",
  "new-workspace": "sidebar-global-new-workspace",
  library: "sidebar-library",
  schedules: "sidebar-schedules",
  dots: "sidebar-dots",
  activity: "sidebar-activity",
  artifacts: "sidebar-artifacts",
  "shared-apps": "sidebar-shared-apps",
} as const;

export type SidebarNavKey = keyof typeof SHELL_ROW_TEST_IDS;

/** The rows a fresh install shows, in order. */
export const FRESH_INSTALL_ROWS: SidebarNavKey[] = [
  "search",
  "new-workspace",
  "library",
  "schedules",
  "dots",
];

/** The rows a fresh install keeps hidden, in the order Settings lists them after the shown ones. */
export const FRESH_INSTALL_HIDDEN_ROWS: SidebarNavKey[] = ["activity", "artifacts", "shared-apps"];

export interface SidebarNavPreference {
  key: string;
  visible: boolean;
}

function shellRow(page: Page, key: string): Locator {
  // `:visible` rather than a plain testID: the shell keeps a compact copy of the
  // sidebar mounted, so the pinned row is the first visible match.
  if (key in SHELL_ROW_TEST_IDS) {
    return page
      .locator(`[data-testid="${SHELL_ROW_TEST_IDS[key as SidebarNavKey]}"]:visible`)
      .first();
  }
  const [, pluginId, itemId] = key.split(":");
  return page.locator(`[data-testid="plugin-sidebar-${pluginId}-${itemId}"]:visible`).first();
}

function settingsRow(page: Page, key: string): Locator {
  return page.getByTestId(`sidebar-nav-item-${key}`);
}

function itemLabel(key: "schedules"): string {
  return { schedules: "Schedules" }[key];
}

async function rowTop(locator: Locator): Promise<number | null> {
  const box = await locator.boundingBox();
  return box?.y ?? null;
}

export async function seedSidebarNavPreferences(
  page: Page,
  preferences: SidebarNavPreference[],
): Promise<void> {
  await page.addInitScript(
    ({ key, sidebarNavItems }) => {
      const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
      if (settings.sidebarNavItems) return;
      localStorage.setItem(key, JSON.stringify({ ...settings, sidebarNavItems }));
    },
    { key: APP_SETTINGS_KEY, sidebarNavItems: preferences },
  );
}

/** Seeds stored footer rows once; a reload keeps whatever the app wrote since. */
export async function seedSidebarFooterPreferences(
  page: Page,
  preferences: SidebarNavPreference[],
): Promise<void> {
  await page.addInitScript(
    ({ key, sidebarFooterItems }) => {
      const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
      if (settings.sidebarFooterItems) return;
      localStorage.setItem(key, JSON.stringify({ ...settings, sidebarFooterItems }));
    },
    { key: APP_SETTINGS_KEY, sidebarFooterItems: preferences },
  );
}

/**
 * Turns the footer's computer stats row off. It fills in from the host's readings after load and
 * lifts the footer's top edge by its own height, which a layout-stability check on another
 * footer item should not count.
 */
export async function hideSidebarComputerStats(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
    localStorage.setItem(key, JSON.stringify({ ...settings, sidebarComputerStats: false }));
  }, APP_SETTINGS_KEY);
}

export async function openSidebarNavSettings(page: Page): Promise<void> {
  await openSettings(page);
  await openSettingsSection(page, "sidebar");
  // A phone has no footer, so its Settings lists the header card only.
  const compact = (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) < 600;
  const card = compact ? "sidebar-nav-section-header" : "sidebar-nav-section-footer";
  await expect(page.getByTestId(card)).toBeVisible({ timeout: 30_000 });
}

export async function leaveSettings(page: Page): Promise<void> {
  await clickSettingsBackToWorkspace(page);
}

export async function moveSidebarNavItemUp(page: Page, key: string): Promise<void> {
  await settingsRow(page, key).getByRole("button", { name: "Move up", exact: true }).click();
}

export async function setSidebarNavItemVisible(
  page: Page,
  key: "schedules",
  visible: boolean,
  label = itemLabel(key),
): Promise<void> {
  const toggle = label
    ? settingsRow(page, key).getByRole("switch", {
        name: label,
        exact: true,
      })
    : settingsRow(page, key).getByTestId(`sidebar-nav-toggle-${key}`);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(visible));
}

export async function expectSidebarNavSettingsRow(
  page: Page,
  expected: { key: string; label: string; visible: boolean },
): Promise<void> {
  const row = settingsRow(page, expected.key);
  await expect(row).toBeVisible();
  await expect(row.getByText(expected.label, { exact: true })).toBeVisible();
  const toggle = row.getByRole("switch", { name: expected.label, exact: true });
  await expect(toggle).toHaveAccessibleName(expected.label);
  await expect(toggle).toHaveAttribute("aria-checked", String(expected.visible));
}

/** Every row Settings lists for the header, shown or hidden, and nothing else. */
export async function expectSidebarNavSettingsOrder(
  page: Page,
  keys: SidebarNavKey[],
): Promise<void> {
  const rows = page
    .getByTestId("sidebar-nav-section-header")
    .locator('[data-testid^="sidebar-nav-item-"]');
  await expect
    .poll(() => rows.evaluateAll((found) => found.map((row) => row.getAttribute("data-testid"))), {
      message: "Expected sidebar nav settings rows in order",
      timeout: 15_000,
    })
    .toEqual(keys.map((key) => `sidebar-nav-item-${key}`));
}

/**
 * The phone sidebar draws Search in its top row and New in its bottom bar; the other rows are icons
 * on the bottom bar, then rows of the More sheet, in the saved order. Exactly `keys` are offered.
 */
export async function expectPhoneSidebarRows(page: Page, keys: SidebarNavKey[]): Promise<void> {
  const fixed: SidebarNavKey[] = ["search", "new-workspace"];
  for (const key of fixed) {
    await expect(page.locator(`[data-testid="${SHELL_ROW_TEST_IDS[key]}"]:visible`)).toHaveCount(
      keys.includes(key) ? 1 : 0,
    );
  }
  const dock = page.locator('[data-testid="sidebar-icon-row"]:visible');
  await expect(dock).toHaveCount(1);
  await page.locator('[data-testid="sidebar-more"]:visible').click();
  // A sheet's test id is on its scrolled content.
  const sheet = page.getByTestId("sidebar-mobile-more-content");
  await expect(sheet).toBeVisible();
  const movable = (Object.keys(SHELL_ROW_TEST_IDS) as SidebarNavKey[]).filter(
    (key) => !fixed.includes(key),
  );
  const selector = movable.map((key) => `[data-testid="${SHELL_ROW_TEST_IDS[key]}"]`).join(",");
  const testIds = (root: Locator) =>
    root
      .locator(selector)
      .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-testid")));
  await expect
    .poll(async () => [...(await testIds(dock)), ...(await testIds(sheet))], {
      message: "Expected the bottom bar then the More sheet in order",
      timeout: 15_000,
    })
    .toEqual(keys.filter((key) => !fixed.includes(key)).map((key) => SHELL_ROW_TEST_IDS[key]));
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
}

/** The navigation rows the app shell shows, top to bottom: exactly these and no others. */
export async function expectSidebarOrder(page: Page, keys: SidebarNavKey[]): Promise<void> {
  const all = Object.keys(SHELL_ROW_TEST_IDS) as SidebarNavKey[];
  await expect
    .poll(
      async () => {
        const measured = await Promise.all(
          all.map(async (key) => {
            const shown = (await shellRow(page, key).count()) > 0;
            return { key, top: shown ? await rowTop(shellRow(page, key)) : null };
          }),
        );
        return measured
          .filter((row): row is { key: SidebarNavKey; top: number } => row.top !== null)
          .sort((a, b) => a.top - b.top)
          .map((row) => row.key);
      },
      { message: "Expected app shell sidebar rows in order", timeout: 15_000 },
    )
    .toEqual(keys);
}

export async function expectSidebarItemHidden(page: Page, key: string): Promise<void> {
  const testID =
    key in SHELL_ROW_TEST_IDS
      ? SHELL_ROW_TEST_IDS[key as SidebarNavKey]
      : (() => {
          const [, pluginId, itemId] = key.split(":");
          return `plugin-sidebar-${pluginId}-${itemId}`;
        })();
  await expect(page.locator(`[data-testid="${testID}"]:visible`)).toHaveCount(0);
}

export async function expectStoredSidebarNav(
  page: Page,
  expected: SidebarNavPreference[],
): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((key) => {
          const raw = localStorage.getItem(key);
          return raw ? (JSON.parse(raw).sidebarNavItems ?? null) : null;
        }, APP_SETTINGS_KEY),
      { timeout: 15_000 },
    )
    .toEqual(expected);
}

async function expectVerticalOrder<Key extends string>(
  keys: Key[],
  locate: (key: Key) => Locator,
  subject: string,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const measured = await Promise.all(
          keys.map(async (key) => ({ key, top: await rowTop(locate(key)) })),
        );
        if (!measured.every((entry): entry is { key: Key; top: number } => entry.top !== null))
          return null;
        return measured.sort((a, b) => a.top - b.top).map((entry) => entry.key);
      },
      { message: `Expected ${subject} in order`, timeout: 15_000 },
    )
    .toEqual(keys);
}

/** Persisted footer row key -> the testID the app shell renders that row with. */
function shellFooterTestID(key: string): string {
  if (key === "usage") return "sidebar-usage";
  const [, pluginId, itemId] = key.split(":");
  return `plugin-sidebar-footer-${pluginId}-${itemId}`;
}

function shellFooterRow(page: Page, key: string): Locator {
  return page.locator(`[data-testid="${shellFooterTestID(key)}"]:visible`).first();
}

function footerSettingsRows(page: Page): Locator {
  return page
    .getByTestId("sidebar-nav-section-footer")
    .locator('[data-testid^="sidebar-nav-item-"]');
}

export async function expectFooterSettingsKeys(page: Page, keys: string[]): Promise<void> {
  await expect
    .poll(async () =>
      (
        await footerSettingsRows(page).evaluateAll((rows) =>
          rows.map((row) => row.getAttribute("data-testid")),
        )
      ).map((testID) => testID?.replace("sidebar-nav-item-", "")),
    )
    .toEqual(keys);
}

export async function moveFooterItemUp(page: Page, key: string): Promise<void> {
  await page
    .getByTestId("sidebar-nav-section-footer")
    .getByTestId(`sidebar-nav-move-up-${key}`)
    .click();
}

function footerItemSwitch(page: Page, key: string): Locator {
  return page.getByTestId("sidebar-nav-section-footer").getByTestId(`sidebar-nav-toggle-${key}`);
}

export async function setFooterItemVisible(
  page: Page,
  key: string,
  visible: boolean,
): Promise<void> {
  const toggle = footerItemSwitch(page, key);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(visible));
}

/** Whether Settings > Sidebar shows a footer item as on. */
export async function expectFooterItemSetting(
  page: Page,
  key: string,
  visible: boolean,
): Promise<void> {
  await expect(footerItemSwitch(page, key)).toHaveAttribute("aria-checked", String(visible));
}

export async function expectFooterOrder(page: Page, keys: string[]): Promise<void> {
  await expectVerticalOrder(keys, (key) => shellFooterRow(page, key), "sidebar footer rows");
}

export async function expectFooterItemHidden(page: Page, key: string): Promise<void> {
  await expect(page.locator(`[data-testid="${shellFooterTestID(key)}"]:visible`)).toHaveCount(0);
}

// Browser layout boxes include floating-point rounding, even for whole-pixel styles.
const FOOTER_GEOMETRY_TOLERANCE = 0.01;

// A wide window keeps only the footer rows in the sidebar footer; Archived shares the Projects
// header with display preferences and Add project. The computer switcher, Usage and the account
// menu are in the Quick Access Bar. A phone has no footer.
/**
 * The bar mirrors the fresh-install header rows under Home. Search is in the docked sidebar's top
 * row, so the bar leaves it out while the sidebar is open.
 */
export const BAR_UPPER_CONTROLS = [
  "quick-access-home",
  "quick-access-library",
  "sidebar-schedules",
  "sidebar-dots",
];
export const BAR_LOWER_CONTROLS = [
  "sidebar-hosts-trigger",
  "sidebar-usage-icon",
  "sidebar-account-menu",
];

function footerBoxes(page: Page, selector: string) {
  // Read one browser-frame snapshot: the compact drawer can translate between separate RPCs.
  return page.locator(selector).evaluateAll((elements) =>
    elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { testID: element.getAttribute("data-testid"), x, y, width, height };
    }),
  );
}

function visibleSelector(testIDs: string[], scope = ""): string {
  return testIDs.map((testID) => `${scope}[data-testid="${testID}"]:visible`).join(",");
}

/** The docked footer's exact controls, their order and geometry. */
export async function expectFooter(page: Page): Promise<void> {
  const headerIDs = ["sidebar-display-preferences-menu", "sidebar-archived", "sidebar-add-project"];
  const header = await footerBoxes(page, visibleSelector(headerIDs));
  expect(header.map((box) => box.testID)).toEqual(headerIDs);
  for (const box of header) {
    expect(Math.abs(box.y - header[0]!.y)).toBeLessThan(FOOTER_GEOMETRY_TOLERANCE);
    expect(Math.abs(box.height - header[0]!.height)).toBeLessThan(FOOTER_GEOMETRY_TOLERANCE);
  }
  await expect(
    page.locator('[data-testid="sidebar-footer"] [data-testid="sidebar-archived"]'),
  ).toHaveCount(0);
  await expect(page.locator('[data-testid="sidebar-add-project"]:visible')).toHaveCount(1);
  await expect(
    page.locator('[data-testid="sidebar-footer"] [data-testid="sidebar-add-project"]'),
  ).toHaveCount(0);
  for (const [group, testIDs] of [
    ["quick-access-upper", BAR_UPPER_CONTROLS],
    ["quick-access-lower", BAR_LOWER_CONTROLS],
  ] as const) {
    const bar = await footerBoxes(page, visibleSelector(testIDs, `[data-testid="${group}"] `));
    expect(bar.map((box) => box.testID)).toEqual(testIDs);
    expect(bar.map((box) => box.y)).toEqual(bar.map((box) => box.y).sort((a, b) => a - b));
    for (const box of bar) {
      expect(Math.abs(box.width - bar[0]!.width)).toBeLessThan(FOOTER_GEOMETRY_TOLERANCE);
      expect(Math.abs(box.x - bar[0]!.x)).toBeLessThan(FOOTER_GEOMETRY_TOLERANCE);
    }
  }
}

/** A docked footer draws one separator above its rows, and none without rows. */
export async function expectFooterSeparator(page: Page, shown: boolean): Promise<void> {
  const separator = page.locator('[data-testid="sidebar-footer-separator"]:visible');
  await expect(separator).toHaveCount(shown ? 1 : 0);
  expect(
    await separator.evaluateAll((elements) =>
      elements.map((element) => getComputedStyle(element).borderBottomWidth),
    ),
  ).toEqual(shown ? ["1px"] : []);
}

export async function hoverAddProject(page: Page): Promise<void> {
  await page.locator('[data-testid="sidebar-add-project"]:visible').hover();
  const tooltip = page.getByTestId("sidebar-add-project-tooltip");
  await expect(
    tooltip.getByText("Create a project or add an existing one.", { exact: true }),
  ).toBeVisible();
  await expect(tooltip.getByText("Ctrl+O", { exact: true })).toBeVisible();
}

export async function footerScreenshot(page: Page, name: string): Promise<void> {
  const directory = process.env.PASEO_QA_SCREENSHOT_DIR;
  if (!directory) return;
  await page.waitForTimeout(600);
  await page.addStyleTag({ content: ".__expo_fast_refresh { display: none !important; }" });
  await page.screenshot({ path: path.join(directory, `${name}.png`) });
}
