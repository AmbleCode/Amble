/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ClientPreviewBridge } from "@/features/mobile-viewer/client-preview/contracts";

const state = vi.hoisted(() => ({
  bridge: undefined as ClientPreviewBridge | undefined,
}));

// The real `useSavedSharedApps` runs here on purpose: this suite is the sidebar's evidence that
// drawing the row reads the local saved list and nothing else. Unistyles, AsyncStorage and the
// router are the shared jsdom doubles from the package setup.
vi.mock("@/features/mobile-viewer/client-preview/platform", () => ({
  getClientPreviewBridge: () => state.bridge,
}));

vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => () => void) => {
    React.useEffect(effect, [effect]);
  },
}));

import { useSharedAppsNavState } from "./use-shared-apps-nav";

function Probe() {
  const { count, available } = useSharedAppsNavState();
  return <div data-testid="probe" data-count={count} data-available={String(available)} />;
}

function fixture(apps: Array<{ connectionId: string; label: string }>): ClientPreviewBridge {
  return {
    hostState: vi.fn(async () => ({ targets: [], devices: [] })),
    approve: vi.fn(),
    revoke: vi.fn(async () => {}),
    enroll: vi.fn(),
    connections: vi.fn(async () => apps),
    open: vi.fn(),
    close: vi.fn(async () => {}),
    state: vi.fn(async () => ({ state: "ready" as const })),
  } satisfies ClientPreviewBridge;
}

beforeEach(() => {
  state.bridge = undefined;
});
afterEach(cleanup);

it("reports the saved count and availability from the local saved list", async () => {
  state.bridge = fixture([
    { connectionId: "a", label: "Stockroom" },
    { connectionId: "b", label: "Daybook" },
  ]);
  const view = render(<Probe />);
  await waitFor(() =>
    expect(view.getByTestId("probe").getAttribute("data-available")).toBe("true"),
  );
  expect(view.getByTestId("probe").getAttribute("data-count")).toBe("2");
});

it("hides the row when the saved list is empty", async () => {
  state.bridge = fixture([]);
  const view = render(<Probe />);
  await waitFor(() => expect(state.bridge?.connections).toHaveBeenCalled());
  expect(view.getByTestId("probe").getAttribute("data-available")).toBe("false");
  expect(view.getByTestId("probe").getAttribute("data-count")).toBe("0");
});

it("hides the row when there is no client-preview bridge", async () => {
  state.bridge = undefined;
  const view = render(<Probe />);
  await waitFor(() =>
    expect(view.getByTestId("probe").getAttribute("data-available")).toBe("false"),
  );
  expect(view.getByTestId("probe").getAttribute("data-count")).toBe("0");
});

it("never asks a host for state to decide whether to draw the row", async () => {
  const bridge = fixture([{ connectionId: "a", label: "Stockroom" }]);
  state.bridge = bridge;
  render(<Probe />);
  await waitFor(() => expect(bridge.connections).toHaveBeenCalled());
  expect(bridge.hostState).not.toHaveBeenCalled();
  expect(bridge.state).not.toHaveBeenCalled();
});

it("hides the row when the saved read fails, and never reaches for a host instead", async () => {
  const bridge = fixture([]);
  bridge.connections = vi.fn(async () => {
    throw new Error("secure storage");
  });
  state.bridge = bridge;
  const view = render(<Probe />);
  await waitFor(() =>
    expect(view.getByTestId("probe").getAttribute("data-available")).toBe("false"),
  );
  expect(bridge.hostState).not.toHaveBeenCalled();
});
