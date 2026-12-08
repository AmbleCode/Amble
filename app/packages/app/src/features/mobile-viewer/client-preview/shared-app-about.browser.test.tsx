import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { page, userEvent } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SharedWithYouSection } from "./shared-with-you";
import { AppLibrary } from "./app-library";
import { AppViewerMenu } from "./app-viewer-menu";
import { SharedAppSafety } from "./shared-app-safety";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";
vi.mock("@/features/account-billing/account", () => ({
  AccountSection: () => <div>Account sign-in</div>,
}));

const fixture = vi.hoisted(() => ({
  mode: "dark",
  scale: 1,
  connections: vi.fn(),
  hostState: vi.fn(),
  open: vi.fn(),
  push: vi.fn(),
  blocked: false,
  senderSafety: vi.fn(),
  setSenderBlocked: vi.fn(),
  confirm: vi.fn(),
  report: vi.fn(),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/features/safety/safety-reporting/config", () => ({
  isSafetyReportingEnabled: () => true,
  REPORT_POLICY_TTL_MS: 30_000,
}));
vi.mock("@/features/safety/safety-reporting/transport", () => ({
  createSafetyReportTransport: () => ({ request: fixture.report, close: () => {} }),
}));
vi.mock("./platform", () => ({ getClientPreviewBridge: () => fixture }));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: fixture.push }),
  useFocusEffect: (effect: () => () => void) => React.useEffect(effect, [effect]),
}));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
  useIsCompactFormFactor: () => window.innerWidth < 720,
}));
// Exercise the real desktop overlay, including the compact Electron presentation.
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => true,
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({ "common.actions.close": "Close", "common.actions.dismiss": "Dismiss" })[key] ?? key,
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, size]) => [key, size * fixture.scale]),
      ),
    };
  };
  return {
    StyleSheet: {
      ...StyleSheet,
      create: (styles: object | ((theme: ReturnType<typeof current>) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key: string) => styles(current())[key] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType) =>
      ({ uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object }) =>
        React.createElement(Component, { ...props, ...uniProps?.(current()) }),
  };
});

const LONG_NAME = "Temporary Concierge viewer review for the coastal survey team";
const apps = [
  { connectionId: "concierge", label: LONG_NAME },
  { connectionId: "daybook", label: "Daybook" },
];
let root: Root;
let container: HTMLDivElement;
const noop = () => {};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.mode = "dark";
  fixture.scale = 1;
  fixture.connections.mockResolvedValue(apps);
  fixture.blocked = false;
  fixture.senderSafety.mockImplementation(async () => ({
    serverId: "host:shared",
    blocked: fixture.blocked,
  }));
  fixture.setSenderBlocked.mockImplementation(async ({ blocked }: { blocked: boolean }) => {
    fixture.blocked = blocked;
  });
  fixture.confirm.mockResolvedValue(true);
  useAppLibraryPins.setState({ pinnedConnectionIds: [] });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  document.body.style.backgroundColor = "";
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode, width = 1024) {
  await page.viewport(width, 800);
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.backgroundColor = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.surface0;
  container = document.createElement("div");
  Object.assign(container.style, { padding: "24px", width: "100%", boxSizing: "border-box" });
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(node));
}

test.each([320, 1024])(
  "shared-app report review and recipient controls fit %ipx without sending on open",
  async (width) => {
    await mount(<SharedAppSafety connectionId="account:shared" label={LONG_NAME} />, width);
    await expect
      .element(page.getByRole("button", { name: "Block sender", exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Block sender", exact: true }).click();
    expect(fixture.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ destructive: true, confirmLabel: "Block sender" }),
    );
    expect(fixture.setSenderBlocked).toHaveBeenCalledWith({
      connectionId: "account:shared",
      blocked: true,
    });
    await expect
      .element(page.getByRole("button", { name: "Unblock sender", exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Report this app", exact: true }).click();
    await expect.element(page.getByLabelText("Report excerpt")).toBeVisible();
    await expect
      .element(page.getByLabelText("Report excerpt"))
      .toHaveValue(expect.stringContaining("Sender computer: host:shared"));
    expect(document.body.textContent).toContain("support@lyrestudio.net");
    expect(fixture.report).not.toHaveBeenCalled();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({
      path: `../../../../../../../output/app-review-remediation-20261016/shared-app-safety-${width}.png`,
    });
  },
);

test("cancelling a block preserves access; closure failure keeps a saved block and offers retry", async () => {
  await mount(<SharedAppSafety connectionId="shared" label="App" />);
  fixture.confirm.mockResolvedValueOnce(false);
  await page.getByRole("button", { name: "Block sender", exact: true }).click();
  expect(fixture.setSenderBlocked).not.toHaveBeenCalled();
  fixture.setSenderBlocked.mockImplementationOnce(async () => {
    fixture.blocked = true;
    throw new Error("PREVIEW_STOP_FAILED");
  });
  await page.getByRole("button", { name: "Block sender", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Unblock sender", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Close shared app again", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Close shared app again", exact: true }).click();
  expect(fixture.setSenderBlocked).toHaveBeenLastCalledWith({
    connectionId: "shared",
    blocked: true,
  });
  await expect
    .poll(() => page.getByRole("button", { name: "Close shared app again", exact: true }).query())
    .toBeNull();
  expect(fixture.blocked).toBe(true);
});

test("a failed unblock keeps the block and offers an unblock retry without claiming closure failure", async () => {
  fixture.blocked = true;
  await mount(<SharedAppSafety connectionId="shared" label="App" />);
  fixture.setSenderBlocked.mockRejectedValueOnce(new Error("PREVIEW_SECURE_STORAGE_UNAVAILABLE"));
  await page.getByRole("button", { name: "Unblock sender", exact: true }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Sender controls could not be read or changed");
  expect(
    page.getByRole("button", { name: "Close shared app again", exact: true }).query(),
  ).toBeNull();
  expect(fixture.blocked).toBe(true);
  await page.getByRole("button", { name: "Unblock sender", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Block sender", exact: true }))
    .toBeVisible();
});

test.each([
  [1024, "dark", 1],
  [1024, "light", 1],
  [320, "dark", 1.4],
] as const)("Library About panel at %ipx, %s, text scale %s", async (width, mode, scale) => {
  fixture.mode = mode;
  fixture.scale = scale;
  await mount(<SharedWithYouSection />, width);
  const tile = page.getByTestId("shared-app-concierge-open");
  await expect.element(tile).toBeVisible();
  const before = tile.element().getBoundingClientRect();
  await userEvent.hover(tile);
  await page.getByTestId("shared-app-concierge-menu").click();
  await page.getByTestId("shared-app-concierge-menu-about").click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect.element(page.getByTestId("shared-app-about-name")).toHaveTextContent(LONG_NAME);
  await expect.element(page.getByText("App-only access")).toBeVisible();
  expect(container.querySelector('[data-testid="shared-app-about"]')).toBeNull();
  expect(tile.element().getBoundingClientRect().top).toBe(before.top);
  expect(fixture.open).not.toHaveBeenCalled();
  expect(fixture.hostState).not.toHaveBeenCalled();
  expect(fixture.push).not.toHaveBeenCalled();
  const dialog = page.getByRole("dialog").element();
  const box = dialog.getBoundingClientRect();
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(width);
  expect(box.bottom).toBeLessThanOrEqual(800);
  expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth + 1);
  await page.screenshot({
    path: `../../../../.vitest-screenshots/shared-app-about-${mode}-${width}-${scale}.png`,
  });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(page.getByRole("dialog").query()).toBeNull();
  await userEvent.hover(page.getByTestId("shared-app-daybook-open"));
  await page.getByTestId("shared-app-daybook-menu").click();
  await page.getByTestId("shared-app-daybook-menu-about").click();
  await expect.element(page.getByTestId("shared-app-about-name")).toHaveTextContent("Daybook");
  await userEvent.keyboard("{Escape}");
  expect(page.getByRole("dialog").query()).toBeNull();
});

test("closing About preserves the app library search, pins and open target", async () => {
  const connections = [
    ...apps,
    ...Array.from({ length: 6 }, (_, i) => ({ connectionId: `extra-${i}`, label: `App ${i}` })),
  ];
  useAppLibraryPins.setState({ pinnedConnectionIds: ["daybook"] });
  await mount(
    <AppLibrary
      connections={connections}
      busy={false}
      error={null}
      onOpen={fixture.open}
      onRefresh={noop}
    />,
  );
  await page.getByRole("textbox", { name: "Search shared apps" }).fill("Daybook");
  await userEvent.hover(page.getByTestId("shared-app-daybook-open"));
  await page.getByTestId("shared-app-daybook-menu").click();
  await page.getByTestId("shared-app-daybook-menu-about").click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  // The backdrop is an outside-click target with a label, not a button in the focus order.
  await page.getByLabelText("Dismiss", { exact: true }).click({ position: { x: 5, y: 5 } });
  expect(page.getByRole("dialog").query()).toBeNull();
  await expect
    .element(page.getByRole("textbox", { name: "Search shared apps" }))
    .toHaveValue("Daybook");
  expect(useAppLibraryPins.getState().pinnedConnectionIds).toEqual(["daybook"]);
  await page.getByTestId("shared-app-daybook-open").click();
  expect(fixture.open).toHaveBeenCalledExactlyOnceWith("daybook");
});

test("the viewer menu opens the same About panel without navigating or reloading", async () => {
  const reload = vi.fn();
  const onBack = vi.fn();
  // eslint-disable-next-line react-perf/jsx-no-new-object-as-prop -- One-shot fixture, not a rendering component.
  const navigation = { reload };
  await mount(<AppViewerMenu title="Daybook" navigation={navigation} onBack={onBack} />);
  await page.getByRole("button", { name: "App menu", exact: true }).click();
  await page.getByText("About this app", { exact: true }).click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect.element(page.getByTestId("shared-app-about-name")).toHaveTextContent("Daybook");
  expect(reload).not.toHaveBeenCalled();
  expect(onBack).not.toHaveBeenCalled();
  await userEvent.keyboard("{Escape}");
  await page.getByRole("button", { name: "App menu", exact: true }).click();
  await page.getByText("Reload app", { exact: true }).click();
  expect(reload).toHaveBeenCalledOnce();
  await page.getByRole("button", { name: "App menu", exact: true }).click();
  await page.getByText("Back to your apps", { exact: true }).click();
  expect(onBack).toHaveBeenCalledOnce();
});

test.each([
  [1024, "dark"],
  [390, "light"],
] as const)(
  "Library expands and searches every shared app in place at %ipx, %s",
  async (width, mode) => {
    fixture.mode = mode;
    const manyApps = Array.from({ length: 12 }, (_, index) => ({
      connectionId: `saved-${index}`,
      label: `App ${index}`,
    }));
    fixture.connections.mockResolvedValue(manyApps);
    await mount(<SharedWithYouSection />, width);
    const seeAll = page.getByTestId("shared-with-you-see-all");
    await expect.element(seeAll).toBeVisible();
    await seeAll.click();
    expect(fixture.push).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("button", { name: "Open App 11", exact: true }))
      .toBeVisible();
    expect(container.querySelector('[data-testid="shared-with-you-see-all"]')).toBeNull();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({
      path: `../../../../../../../output/shared-apps-navigation-20261008/library-expanded-${width}-${mode}.png`,
    });
    const search = page.getByRole("textbox", { name: "Search shared apps" });
    await search.fill("App 11");
    await expect
      .element(page.getByRole("button", { name: "Open App 11", exact: true }))
      .toBeVisible();
    expect(page.getByRole("button", { name: "Open App 0", exact: true }).query()).toBeNull();
    await page.getByTestId("shared-app-saved-11-menu").click();
    await page.getByTestId("shared-app-saved-11-menu-about").click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(search).toHaveValue("App 11");
    await page.getByRole("button", { name: "Open App 11", exact: true }).click();
    expect(fixture.push).toHaveBeenCalledExactlyOnceWith({
      pathname: "/viewer",
      params: { open: "saved-11" },
    });
    expect(fixture.hostState).not.toHaveBeenCalled();
    expect(fixture.open).not.toHaveBeenCalled();
  },
);
