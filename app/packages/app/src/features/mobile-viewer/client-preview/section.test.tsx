/** @vitest-environment jsdom */
import { useCallback, type ReactNode } from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ClientPreviewBridge } from "./contracts";

const state = vi.hoisted(() => ({ bridge: undefined as ClientPreviewBridge | undefined }));

vi.mock("./platform", () => ({
  getClientPreviewBridge: () => state.bridge,
}));
vi.mock("@/desktop/browser/pane", () => ({
  BrowserPane: () => <div>private viewer</div>,
}));
vi.mock("@/desktop/browser/store", () => ({
  useBrowserStore: {
    getState: () => ({
      createBrowser: vi.fn(() => ""),
      updateBrowser: vi.fn(),
      removeBrowser: vi.fn(),
    }),
  },
}));
vi.mock("@/components/retained-panel", () => ({
  useRetainedPanelActive: () => true,
  RetainedPanel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./app-library", () => ({
  AppLibrary: ({
    connections,
    onOpen,
  }: {
    connections: { connectionId: string }[];
    onOpen(id: string): void;
  }) => (
    <div>
      shared app library
      {connections.map((connection) => (
        <FixtureAppTile
          key={connection.connectionId}
          id={connection.connectionId}
          onOpen={onOpen}
        />
      ))}
    </div>
  ),
}));

function FixtureAppTile({ id, onOpen }: { id: string; onOpen(id: string): void }) {
  const open = useCallback(() => onOpen(id), [id, onOpen]);
  return (
    <button type="button" onClick={open}>
      open fixture
    </button>
  );
}
vi.mock("@/features/diagnostics/error-history", () => ({
  ViewerErrorHistorySection: ({ connections }: { connections?: { connectionId: string }[] }) => (
    <div data-testid="viewer-error-history">{connections?.length ?? 0}</div>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onPress }: { children: ReactNode; onPress(): void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  ),
}));

import { ReceivedAppsScreen } from "./section";

function fixtureBridge(): ClientPreviewBridge {
  return {
    hostState: vi.fn(async () => ({ targets: [], devices: [] })),
    approve: vi.fn(),
    revoke: vi.fn(async () => {}),
    enroll: vi.fn(),
    connections: vi.fn(async () => []),
    open: vi.fn(),
    close: vi.fn(async () => {}),
    state: vi.fn(async () => ({ state: "ready" as const })),
  } satisfies ClientPreviewBridge;
}

beforeEach(() => {
  state.bridge = undefined;
});
afterEach(cleanup);

it("states the client limit instead of offering a viewer when no bridge exists", () => {
  const view = render(<ReceivedAppsScreen />);
  const notice = view.getByText(/PREVIEW_CLIENT_UNAVAILABLE/);
  expect(notice.textContent).toContain("Amble desktop or mobile app");
  expect(view.queryByTestId("private-client-section")).toBeNull();
});

it("renders the received-app library when a bridge is present", async () => {
  const bridge = fixtureBridge();
  state.bridge = bridge;
  const view = render(<ReceivedAppsScreen />);
  expect(view.getByTestId("private-client-section")).toBeTruthy();
  expect(view.getByText("shared app library")).toBeTruthy();
  await waitFor(() => expect(bridge.connections).toHaveBeenCalled());
});

it("shows the host deadline and explicitly keeps the same viewer running", async () => {
  const bridge = fixtureBridge();
  const deadline = Date.now() + 25000;
  bridge.connections = vi.fn(async () => [{ connectionId: "saved-app", label: "App" }]);
  bridge.open = vi.fn(async () => ({
    viewerId: "viewer",
    url: "https://localhost",
    partition: "private",
  }));
  bridge.state = vi.fn(async () => ({ state: "ready" as const, idleDeadlineAt: deadline }));
  bridge.keepRunning = vi.fn(async () => ({ idleDeadlineAt: deadline + 300000 }));
  state.bridge = bridge;
  const view = render(<ReceivedAppsScreen />);
  await waitFor(() => expect(view.getByText("open fixture")).toBeTruthy());
  fireEvent.click(view.getByText("open fixture"));
  await waitFor(() => expect(view.getByTestId("private-client-idle-warning")).toBeTruthy());
  fireEvent.click(view.getByText("Keep running"));
  await waitFor(() => expect(bridge.keepRunning).toHaveBeenCalledWith({ viewerId: "viewer" }));
  await waitFor(() => expect(view.queryByTestId("private-client-idle-warning")).toBeNull());
});

it("offers Keep running after automatic stop fails past the deadline", async () => {
  const bridge = fixtureBridge();
  const deadline = Date.now() - 1000;
  bridge.connections = vi.fn(async () => [{ connectionId: "saved-app", label: "App" }]);
  bridge.open = vi.fn(async () => ({
    viewerId: "viewer",
    url: "https://localhost",
    partition: "private",
  }));
  bridge.state = vi.fn(async () => ({
    state: "ready" as const,
    idleDeadlineAt: deadline,
    idleStopFailed: true,
  }));
  bridge.keepRunning = vi.fn(async () => ({ idleDeadlineAt: Date.now() + 300000 }));
  state.bridge = bridge;
  const view = render(<ReceivedAppsScreen />);
  await waitFor(() => expect(view.getByText("open fixture")).toBeTruthy());
  fireEvent.click(view.getByText("open fixture"));
  await waitFor(() => expect(view.getByText(/Automatic app stop failed/)).toBeTruthy());
  fireEvent.click(view.getByText("Keep running"));
  await waitFor(() => expect(bridge.keepRunning).toHaveBeenCalledWith({ viewerId: "viewer" }));
  await waitFor(() => expect(view.queryByText(/Automatic app stop failed/)).toBeNull());
});
