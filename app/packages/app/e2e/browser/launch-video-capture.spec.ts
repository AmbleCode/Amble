import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { openCommandCenter } from "../support/helpers/command-center";
import {
  clickNewTerminal,
  terminalSurfaceLocator,
  waitForTabBar,
} from "../support/helpers/launcher";
import { openAgentRoute, seedMockAgentWorkspace } from "../support/helpers/mock-agent";
import { openSettingsSection } from "../support/helpers/settings";
import { openChangesPanel, openFilesPanel } from "../support/helpers/workspace-tabs";

/**
 * Internal-draft plates for docs/plan/launch-video-30s.md. Real new-UI captures at the desktop
 * (1280x900) and compact (390x844) form factors, driven through the existing fixture harness.
 *
 * Draft only: these are web-viewport captures, not a physical-device or installed-desktop
 * recording. Do not publish as the film master.
 */

const SHOTS = "../../../output/launch-video-30s-draft/plates";

const DEMO_FILES = [
  {
    path: "package.json",
    content: `{\n  "name": "harbor-kitchen",\n  "private": true,\n  "scripts": { "test": "vitest run", "build": "vite build" }\n}\n`,
  },
  {
    path: "src/cart.ts",
    content: [
      "export interface CartItem {",
      "  sku: string;",
      "  name: string;",
      "  priceCents: number;",
      "  quantity: number;",
      "}",
      "",
      "export function cartTotal(items: CartItem[]): number {",
      "  return items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);",
      "}",
      "",
      "export function formatPrice(cents: number): string {",
      "  return `$${(cents / 100).toFixed(2)}`;",
      "}",
      "",
    ].join("\n"),
  },
  {
    path: "src/order.ts",
    content: [
      "import { CartItem, cartTotal } from './cart';",
      "",
      "export function checkout(items: CartItem[], taxRate: number) {",
      "  const subtotal = cartTotal(items);",
      "  const tax = Math.round(subtotal * taxRate);",
      "  return { subtotal, tax, total: subtotal + tax };",
      "}",
      "",
    ].join("\n"),
  },
  {
    path: "src/cart.test.ts",
    content: [
      "import { describe, expect, it } from 'vitest';",
      "import { cartTotal } from './cart';",
      "",
      "describe('cartTotal', () => {",
      "  it('sums line items', () => {",
      "    expect(cartTotal([{ sku: 'a', name: 'Tea', priceCents: 500, quantity: 2 }])).toBe(1000);",
      "  });",
      "});",
      "",
    ].join("\n"),
  },
];

async function introduceWorkingTreeChanges(repoPath: string): Promise<void> {
  const cart = path.join(repoPath, "src", "cart.ts");
  await writeFile(
    cart,
    [
      "export interface CartItem {",
      "  sku: string;",
      "  name: string;",
      "  priceCents: number;",
      "  quantity: number;",
      "}",
      "",
      "export function cartTotal(items: CartItem[]): number {",
      "  return items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);",
      "}",
      "",
      "export function formatPrice(cents: number): string {",
      "  const dollars = Math.floor(cents / 100);",
      "  const remainder = String(cents % 100).padStart(2, '0');",
      "  return `$${dollars}.${remainder}`;",
      "}",
      "",
    ].join("\n"),
  );
  await mkdir(path.join(repoPath, "src", "lib"), { recursive: true });
  await writeFile(
    path.join(repoPath, "src", "lib", "receipt.ts"),
    [
      "import { cartTotal, CartItem, formatPrice } from '../cart';",
      "",
      "export function receiptLine(items: CartItem[]): string {",
      "  return `Total: ${formatPrice(cartTotal(items))}`;",
      "}",
      "",
    ].join("\n"),
  );
}

async function spotlight(page: Page, testId: string) {
  const target = page.getByTestId(testId).first();
  await expect(target).toBeVisible({ timeout: 30_000 });
  return target;
}

test("captures the workspace, tree, diff and terminal at desktop", async ({ page }) => {
  test.setTimeout(240_000);
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "amble-launch-",
    title: "Harbor Kitchen",
    repo: { files: DEMO_FILES },
    initialPrompt: "split this across the four agents and reconcile the results",
  });
  try {
    await introduceWorkingTreeChanges(agent.cwd);
    await page.setViewportSize({ width: 1280, height: 900 });
    await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
    await waitForTabBar(page);
    await spotlight(page, "workspace-tabs-row");
    await page.screenshot({ path: `${SHOTS}/desktop-studio-1280.png` });

    await openFilesPanel(page);
    await page.screenshot({ path: `${SHOTS}/desktop-files-1280.png` });

    await openChangesPanel(page);
    await page.screenshot({ path: `${SHOTS}/desktop-diff-1280.png` });

    await clickNewTerminal(page);
    const terminal = terminalSurfaceLocator(page);
    await expect(terminal).toBeVisible({ timeout: 30_000 });
    await terminal.click();
    await page.keyboard.type("npm test");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `${SHOTS}/desktop-terminal-1280.png` });
  } finally {
    await agent.cleanup();
  }
});

test("captures the command center at desktop", async ({ page }) => {
  test.setTimeout(180_000);
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "amble-launch-command-",
    title: "Harbor Kitchen",
    repo: { files: DEMO_FILES },
    initialPrompt: "run the test suite and fix what fails",
  });
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
    await waitForTabBar(page);
    await openCommandCenter(page);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/desktop-command-center-1280.png` });
  } finally {
    await agent.cleanup();
  }
});

test("captures the experience and appearance settings at desktop", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsSection(page, "appearance");
  await spotlight(page, "experience-mode-setting");
  await page.screenshot({ path: `${SHOTS}/desktop-experience-1280.png` });
});

test("captures the compact workspace at 390", async ({ page }) => {
  test.setTimeout(180_000);
  const agent = await seedMockAgentWorkspace({
    repoPrefix: "amble-launch-compact-",
    title: "Harbor Kitchen",
    repo: { files: DEMO_FILES },
    initialPrompt: "split this across the four agents and reconcile the results",
  });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAgentRoute(page, { workspaceId: agent.workspaceId, agentId: agent.agentId });
    await waitForTabBar(page);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/compact-studio-390.png` });
  } finally {
    await agent.cleanup();
  }
});
