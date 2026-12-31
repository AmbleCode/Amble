import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { flushSync } from "react-dom";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { createRegistriesRoot } from "@/core-actions/testing";
import { i18n } from "@/i18n/i18next";
import { SidebarIconRow } from "./wide";

const state = vi.hoisted(() => ({ width: 340, presses: [] as string[], signedIn: false }));

vi.mock("@/shell-layout/provider", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useLeadingRegionLayout: () => ({ footerControlSize: 28 }),
}));
vi.mock("expo-router", () => ({ router: { push: vi.fn() }, usePathname: () => "/" }));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useActiveWorkspaceSelection: () => null,
}));
vi.mock("@/navigation/settings-navigation", () => ({ openSettingsFromSidebar: vi.fn() }));
vi.mock("@/components/quick-access/use-account-identity", () => ({
  useAccountIdentity: () => ({ signedIn: state.signedIn, email: null }),
}));
vi.mock("@/components/quick-access/account-menu", () => ({
  QuickAccessAccountMenu: () => <div data-testid="sidebar-account-menu">J</div>,
}));
vi.mock("@/components/sidebar/sidebar-help-menu", () => ({
  SidebarHelpMenu: () => null,
  SidebarHelpMenuItems: () => null,
}));
vi.mock("./use-icon-entries", async () => {
  const { FooterIconButton } = await import("@/components/sidebar/sidebar-footer-icon-button");
  const { DropdownMenuItem } = await import("@/components/ui/dropdown-menu");
  const Icon = () => null;
  const entry = (key: string) => ({
    key,
    label: key,
    button: (
      <FooterIconButton
        key={key}
        testID={`icon-${key}`}
        label={key}
        icon={Icon}
        onPress={() => state.presses.push(key)}
      />
    ),
    menu: (
      <DropdownMenuItem key={key} testID={`icon-${key}`} onSelect={() => state.presses.push(key)}>
        {key}
      </DropdownMenuItem>
    ),
  });
  const entries = ["alpha", "bravo", "charlie", "delta", "echo"].map(entry);
  return { useSidebarIconEntries: () => entries };
});

const container = document.createElement("div");
document.body.append(container);
const root = createRegistriesRoot(container);
const HOSTS = { onAddHost: () => {}, onManageHosts: () => {}, onOpenHostSettings: () => {} };

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
afterEach(() => {
  flushSync(() => root.render(null));
  state.presses.length = 0;
  state.signedIn = false;
});
afterAll(() => {
  root.unmount();
  container.remove();
});

async function renderRow(width: number) {
  await page.viewport(1440, 900);
  container.style.width = `${width}px`;
  flushSync(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <SidebarIconRow besideBar={false} onBeforeNavigate={() => {}} hosts={HOSTS} />
      </QueryClientProvider>,
    ),
  );
}

const left = (testID: string) => page.getByTestId(testID).element().getBoundingClientRect().left;

const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20)));

/** Drags in steps, letting dnd-kit measure in between. */
async function dragLeft(element: Element, toLeft: number) {
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const clientY = box.top + box.height / 2;
  const distance = box.left - toLeft;
  const mouse = (target: EventTarget, type: string, clientX: number) =>
    target.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY }),
    );
  mouse(element, "mousedown", x);
  for (const moved of [10, distance]) {
    await frame();
    mouse(document, "mousemove", x - moved);
  }
  await frame();
  mouse(document, "mouseup", x - distance);
}

test("every icon is on the line with Settings at its end when they fit", async () => {
  await renderRow(340);
  await expect.element(page.getByTestId("icon-echo")).toBeVisible();
  expect(page.getByTestId("sidebar-footer-overflow").query()).toBeNull();
  expect(left("sidebar-settings")).toBeGreaterThan(left("icon-echo"));
});

test("a narrow line keeps Settings and lists the rest behind the caret, in order", async () => {
  // 16pt of padding leaves four slots: two icons, the caret and Settings.
  await renderRow(16 + 28 * 4);
  await expect.element(page.getByTestId("icon-bravo")).toBeVisible();
  await expect.element(page.getByTestId("sidebar-settings")).toBeVisible();
  expect(page.getByTestId("icon-charlie").query()).toBeNull();
  await page.getByTestId("sidebar-footer-overflow").click();
  await expect.element(page.getByTestId("icon-echo")).toBeVisible();
  const rows = ["charlie", "delta", "echo"].map(
    (key) => page.getByTestId(`icon-${key}`).element().getBoundingClientRect().top,
  );
  expect(rows).toEqual(rows.toSorted((a, b) => a - b));
  await page.getByTestId("icon-delta").click();
  expect(state.presses).toEqual(["delta"]);
});

test("dragging an icon reorders the line without pressing it", async () => {
  await renderRow(340);
  await expect.element(page.getByTestId("icon-echo")).toBeVisible();
  await dragLeft(page.getByTestId("icon-charlie").element(), left("icon-alpha"));
  await expect.poll(() => left("icon-charlie") < left("icon-alpha")).toBe(true);
  expect(state.presses).toEqual([]);
});

test("the reorder sheet moves an icon with buttons", async () => {
  await renderRow(16 + 28 * 4);
  await page.getByTestId("sidebar-footer-overflow").click();
  await page.getByTestId("sidebar-reorder").click();
  await page.getByTestId("sidebar-reorder-up-echo").click();
  await expect
    .poll(
      () =>
        page.getByTestId("sidebar-reorder-row-echo").element().getBoundingClientRect().top <
        page.getByTestId("sidebar-reorder-row-delta").element().getBoundingClientRect().top,
    )
    .toBe(true);
});

test("signed in, the account ends the line and there is no Settings button", async () => {
  state.signedIn = true;
  await renderRow(340);
  await expect.element(page.getByTestId("sidebar-account-menu")).toBeVisible();
  expect(page.getByTestId("sidebar-settings").query()).toBeNull();
});

test("signed out, Settings is there and the account button is not", async () => {
  await renderRow(340);
  await expect.element(page.getByTestId("sidebar-settings")).toBeVisible();
  expect(page.getByTestId("sidebar-account-menu").query()).toBeNull();
});
