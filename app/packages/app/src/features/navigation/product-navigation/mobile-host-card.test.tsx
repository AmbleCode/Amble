/** @vitest-environment jsdom */
import React from "react";
import { i18n } from "@/i18n/i18next";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";

const fixture = vi.hoisted(() => {
  const closePreviews = vi.fn();
  const toggle = vi.fn();
  const state = { serverIds: [] as string[], toggle };
  const host = (
    serverId: string,
    label: string,
    platform: "macos" | "windows" | "linux" | null = null,
  ) => ({
    serverId,
    label,
    platform,
    appearance: { color: "none" as const, badgeDisplay: null },
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  return {
    closePreviews,
    discover: vi.fn(async () => []),
    refreshConnection: vi.fn(async (_serverId: string) => {}),
    getSnapshot: vi.fn(() => ({ connectionStatus: "online" })),
    toggle,
    state,
    hosts: [host("host-a", "Studio Mac", "macos"), host("host-b", "Build box", "windows")],
  };
});

vi.mock("./preview-teardown", () => ({
  closePreviewsForDeselectedHosts: fixture.closePreviews,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRuntimeSnapshot: () => null,
  getHostRuntimeStore: () => ({
    refreshConnection: fixture.refreshConnection,
    getSnapshot: fixture.getSnapshot,
  }),
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  isNative: true,
  isWeb: false,
  getIsElectron: () => false,
}));
vi.mock("@/features/pairing/pair-device", () => ({ discoverNearbyHosts: fixture.discover }));
vi.mock("@/stores/mobile-host-selection-store", () => ({
  useMobileHostSelection: Object.assign(
    (selector: (state: { serverIds: string[] }) => unknown) => selector(fixture.state),
    { getState: () => fixture.state },
  ),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    testID,
    children,
    header,
  }: {
    visible?: boolean;
    testID?: string;
    children?: React.ReactNode;
    header?: { title: string; actions?: React.ReactNode };
  }) =>
    visible ? (
      <div data-testid={testID}>
        {header?.actions}
        {children}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    onPress,
    testID,
    children,
    loading,
    accessibilityLabel,
  }: {
    onPress?: () => void;
    testID?: string;
    children?: React.ReactNode;
    loading?: boolean;
    accessibilityLabel?: string;
  }) => (
    <button
      type="button"
      data-testid={testID}
      onClick={onPress}
      disabled={loading}
      aria-label={accessibilityLabel}
    >
      {children}
    </button>
  ),
}));

import { MobileHostCard, MobileHostPickerSheet } from "./mobile-host-card";
import { useMobileHostPickerStore } from "./mobile-host-picker-store";

const noop = () => {};

function renderCard(props?: {
  onAddHost?: () => void;
  onOpenHostSettings?: (serverId: string) => void;
  onOpenDeviceAccess?: (serverId: string) => void;
}) {
  const onAddHost = props?.onAddHost ?? noop;
  return render(
    <>
      <MobileHostCard onAddHost={onAddHost} />
      <MobileHostPickerSheet
        onAddHost={onAddHost}
        onOpenHostSettings={props?.onOpenHostSettings ?? noop}
        onOpenDeviceAccess={props?.onOpenDeviceAccess}
      />
    </>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.state.serverIds = ["host-a", "host-b"];
  fixture.hosts[0]!.platform = "macos";
  fixture.hosts[1]!.platform = "windows";
  fixture.toggle.mockClear();
  fixture.closePreviews.mockClear();
  fixture.discover.mockReset().mockResolvedValue([]);
  fixture.refreshConnection.mockReset().mockResolvedValue(undefined);
  fixture.getSnapshot.mockReset().mockReturnValue({ connectionStatus: "online" });
  useMobileHostPickerStore.setState({ open: false });
});
afterEach(cleanup);

test("refresh scans before retrying every saved computer without changing selection", async () => {
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  expect(fixture.discover).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Refresh computers" }));
  await waitFor(() => expect(fixture.refreshConnection).toHaveBeenCalledTimes(2));
  expect(fixture.discover).toHaveBeenCalledWith({ force: true });
  expect(fixture.discover.mock.invocationCallOrder[0]).toBeLessThan(
    fixture.refreshConnection.mock.invocationCallOrder[0]!,
  );
  expect(fixture.refreshConnection.mock.calls).toEqual([["host-a"], ["host-b"]]);
  expect(fixture.toggle).not.toHaveBeenCalled();
  expect(fixture.closePreviews).not.toHaveBeenCalled();
  expect(view.getByTestId("mobile-host-picker")).toBeTruthy();
});

test("refresh remains busy and prevents duplicate scans", async () => {
  let finish!: (hosts: never[]) => void;
  fixture.discover.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  const button = view.getByRole("button", { name: "Refresh computers" });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(button.hasAttribute("disabled")).toBe(true);
  expect(fixture.discover).toHaveBeenCalledTimes(1);
  expect(fixture.refreshConnection).not.toHaveBeenCalled();
  await act(async () => finish([]));
  expect(button.hasAttribute("disabled")).toBe(false);
});

test("blocked discovery still checks saved routes and reports the limitation", async () => {
  fixture.discover.mockRejectedValueOnce(new Error("NET_DISCOVERY_BLOCKED"));
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-refresh-computers"));
  await waitFor(() =>
    expect(view.getByRole("alert").textContent).toContain("NET_DISCOVERY_BLOCKED"),
  );
  expect(fixture.refreshConnection).toHaveBeenCalledTimes(2);
});

test("partial connection failure retains the list and offers recovery", async () => {
  fixture.refreshConnection.mockRejectedValueOnce(new Error("private connection details"));
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-refresh-computers"));
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("connection settings"));
  expect(view.queryByText("private connection details")).toBeNull();
  expect(view.getByTestId("mobile-host-option-host-a")).toBeTruthy();
  expect(fixture.refreshConnection).toHaveBeenCalledTimes(2);
});

test("closing the picker retires the scan before it can reconnect computers", async () => {
  let finish!: (hosts: never[]) => void;
  fixture.discover.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-refresh-computers"));
  fireEvent.click(view.getByTestId("mobile-add-device"));
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  await act(async () => finish([]));
  expect(fixture.refreshConnection).not.toHaveBeenCalled();
  expect(view.getByRole("button", { name: "Refresh computers" }).hasAttribute("disabled")).toBe(
    false,
  );
});

test("summarizes the selection and opens the checkbox sheet", () => {
  const view = renderCard();
  expect(view.getByText("2 computers")).toBeTruthy();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  expect(view.getByTestId("mobile-host-picker")).toBeTruthy();
  expect(view.getByTestId("mobile-host-option-host-a")).toBeTruthy();
  expect(view.getByTestId("mobile-host-option-host-b")).toBeTruthy();
});

test("shows the selected computer's OS icon", () => {
  fixture.state.serverIds = ["host-a"];
  const view = renderCard();
  expect(view.getByTestId("sidebar-host-platform-macos")).toBeTruthy();
});

test("keeps the generic desktop icon for a multi-computer selection", () => {
  fixture.state.serverIds = ["host-a", "host-b"];
  const view = renderCard();
  expect(view.queryByTestId("sidebar-host-platform-macos")).toBeNull();
  expect(view.getByTestId("sidebar-host-platform-generic")).toBeTruthy();
});

test("keeps the generic desktop icon when the selected computer's platform is unknown", () => {
  fixture.state.serverIds = ["host-a"];
  fixture.hosts[0]!.platform = null;
  const view = renderCard();
  expect(view.queryByTestId("sidebar-host-platform-macos")).toBeNull();
  expect(view.getByTestId("sidebar-host-platform-generic")).toBeTruthy();
});

test("deselecting a host closes its preview before the store toggle", () => {
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-host-option-host-a"));
  expect(fixture.closePreviews).toHaveBeenCalledWith(["host-a"]);
  expect(fixture.toggle).toHaveBeenCalledWith("host-a");
});

test("keeps the last host checked without closing any preview", () => {
  fixture.state.serverIds = ["host-a"];
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-host-option-host-a"));
  expect(fixture.closePreviews).not.toHaveBeenCalled();
  expect(fixture.toggle).toHaveBeenCalledWith("host-a");
});

test("selecting a host that was off closes nothing", () => {
  fixture.state.serverIds = ["host-a"];
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-host-option-host-b"));
  expect(fixture.closePreviews).not.toHaveBeenCalled();
  expect(fixture.toggle).toHaveBeenCalledWith("host-b");
});

test("a host row's settings action opens that host and closes the sheet", () => {
  const onOpenHostSettings = vi.fn();
  const view = renderCard({ onOpenHostSettings });
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-host-settings-host-b"));
  expect(onOpenHostSettings).toHaveBeenCalledWith("host-b");
  expect(view.queryByTestId("mobile-host-picker")).toBeNull();
});

test("add another computer closes the sheet and delegates enrollment", () => {
  const onAddHost = vi.fn();
  const view = renderCard({ onAddHost });
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-add-device"));
  expect(onAddHost).toHaveBeenCalledTimes(1);
  expect(view.queryByTestId("mobile-host-picker")).toBeNull();
});

test("hides Devices & Access when the caller does not offer it", () => {
  const view = renderCard();
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  expect(view.queryByTestId("mobile-device-access")).toBeNull();
});

test("Devices & Access opens for the first selected host when offered", () => {
  const onOpenDeviceAccess = vi.fn();
  const view = renderCard({ onOpenDeviceAccess });
  fireEvent.click(view.getByTestId("sidebar-hosts-trigger"));
  fireEvent.click(view.getByTestId("mobile-device-access"));
  expect(onOpenDeviceAccess).toHaveBeenCalledWith("host-a");
  expect(view.queryByTestId("mobile-host-picker")).toBeNull();
});
