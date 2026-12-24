/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedAppInitials } from "./shared-app-tile";
import type { ClientPreviewBridge } from "./contracts";
import { SharedWithYouSection, useSavedSharedApps } from "./shared-with-you";
import { useAppLibraryPins, useAppLibraryRecents } from "./app-library-pins";

const state = vi.hoisted(() => ({
  bridge: undefined as ClientPreviewBridge | undefined,
  pushed: [] as unknown[],
  platform: "web",
}));
const forgetConfirmation = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: forgetConfirmation.ask }));

vi.mock("./platform", () => ({ getClientPreviewBridge: () => state.bridge }));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: (target: unknown) => state.pushed.push(target) }),
  // The section reads the saved list again when its screen regains focus; the test drives
  // that explicitly rather than waiting on a navigator.
  useFocusEffect: (effect: () => () => void) => {
    React.useEffect(effect, [effect]);
  },
}));
vi.mock("react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native")>();
  return {
    ...actual,
    Platform: {
      ...actual.Platform,
      get OS() {
        return state.platform;
      },
    },
  };
});

function Probe() {
  const { status, apps } = useSavedSharedApps();
  return (
    <div data-testid="probe" data-status={status}>
      {apps.map((app) => app.label).join(",")}
    </div>
  );
}

function fixture(): ClientPreviewBridge {
  return {
    hostState: vi.fn(async () => ({ targets: [], devices: [] })),
    approve: vi.fn(),
    revoke: vi.fn(async () => {}),
    enroll: vi.fn(),
    connections: vi.fn(async () => [
      { connectionId: "shared-1", label: "Stockroom" },
      { connectionId: "shared-2", label: "Daybook" },
    ]),
    open: vi.fn(),
    close: vi.fn(async () => {}),
    state: vi.fn(async () => ({ state: "ready" as const })),
  } satisfies ClientPreviewBridge;
}

beforeEach(() => {
  forgetConfirmation.ask.mockReset();
  forgetConfirmation.ask.mockResolvedValue(true);
  state.bridge = undefined;
  state.pushed = [];
  state.platform = "web";
  useAppLibraryPins.setState({ pinnedConnectionIds: [] });
  useAppLibraryRecents.setState({ lastOpenedAt: {} });
});

it("Library Forget removes the chosen local app and retains sibling pin and exact viewer route", async () => {
  const api = fixture();
  let saved = [
    { connectionId: "shared-1", label: "Stockroom", appOnly: true as const },
    { connectionId: "shared-2", label: "Daybook", appOnly: true as const },
    { connectionId: "owner:host", label: "Owner computer" },
  ];
  api.connections = vi.fn(async () => saved);
  api.forgetConnection = vi.fn(async (id) => {
    saved = saved.filter((app) => app.connectionId !== id);
  });
  state.bridge = api;
  useAppLibraryPins.setState({ pinnedConnectionIds: ["shared-2"] });
  const view = render(<SharedWithYouSection />);
  await view.findByRole("button", { name: "Open Stockroom" });
  fireEvent.click(view.getByText("See all (3)"));
  fireEvent.click(view.getByTestId("shared-app-owner:host-menu"));
  expect(view.queryByTestId("shared-app-owner:host-menu-forget")).toBeNull();
  fireEvent.click(view.getByTestId("shared-app-owner:host-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu-forget"));
  await waitFor(() => expect(view.queryByRole("button", { name: "Open Stockroom" })).toBeNull());
  expect(api.forgetConnection).toHaveBeenCalledExactlyOnceWith("shared-1");
  expect(api.hostState).not.toHaveBeenCalled();
  expect(api.revoke).not.toHaveBeenCalled();
  expect(view.getByTestId("shared-app-shared-2-pin")).toBeTruthy();
  fireEvent.click(view.getByRole("button", { name: "Open Daybook, pinned" }));
  expect(state.pushed).toEqual([{ pathname: "/viewer", params: { open: "shared-2" } }]);
});

it("cancelled Library Forget keeps pins, About and all local saved apps", async () => {
  const api = fixture();
  api.connections = vi.fn(async () => [
    { connectionId: "shared-1", label: "Stockroom", appOnly: true as const },
    { connectionId: "shared-2", label: "Daybook", appOnly: true as const },
  ]);
  api.forgetConnection = vi.fn();
  state.bridge = api;
  forgetConfirmation.ask.mockResolvedValue(false);
  const view = render(<SharedWithYouSection />);
  await view.findByTestId("shared-app-shared-1-menu");
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu-forget"));
  await waitFor(() => expect(view.queryByTestId("shared-app-shared-1-spinner")).toBeNull());
  expect(api.forgetConnection).not.toHaveBeenCalled();
  expect(api.connections).toHaveBeenCalledOnce();
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu-pin"));
  expect(useAppLibraryPins.getState().pinnedConnectionIds).toEqual(["shared-1"]);
  fireEvent.click(view.getByTestId("shared-app-shared-2-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-2-menu-about"));
  expect(view.getByRole("dialog")).toBeTruthy();
  expect(api.hostState).not.toHaveBeenCalled();
});

it.each([false, true])(
  "completed Forget with failed saved-list read keeps truthful feedback when lastApp=%s",
  async (lastApp) => {
    const api = fixture();
    let saved: Awaited<ReturnType<ClientPreviewBridge["connections"]>> = [
      { connectionId: "manual", label: "Saved app", appOnly: true },
      ...(!lastApp
        ? [{ connectionId: "sibling", label: "Sibling app", appOnly: true as const }]
        : []),
    ];
    let unreadable = false;
    api.connections = vi.fn(async () => {
      if (unreadable) throw new Error("private-saved-record");
      return saved;
    });
    api.forgetConnection = vi.fn(async (id) => {
      saved = saved.filter((app) => app.connectionId !== id);
      unreadable = true;
    });
    state.bridge = api;
    const view = render(<SharedWithYouSection />);
    await view.findByTestId("shared-app-manual-menu");
    fireEvent.click(view.getByTestId("shared-app-manual-menu"));
    fireEvent.click(view.getByTestId("shared-app-manual-menu-forget"));
    expect((await view.findByTestId("shared-with-you-forget-error")).textContent).toContain(
      "The saved app was removed",
    );
    expect(view.queryByTestId("shared-app-manual")).toBeNull();
    if (!lastApp) expect(view.getByRole("button", { name: "Open Sibling app" })).toBeTruthy();
    expect(saved).toHaveLength(lastApp ? 0 : 1);
    expect(api.connections).toHaveBeenCalledTimes(2);
    expect(api.revoke).not.toHaveBeenCalled();
    expect(api.open).not.toHaveBeenCalled();
    expect(view.queryByText("private-saved-record")).toBeNull();
  },
);
afterEach(cleanup);

it("reports no bridge as unavailable rather than failing the surface", async () => {
  const view = render(<Probe />);
  expect(view.getByTestId("probe").getAttribute("data-status")).toBe("unavailable");
});

it("reads the saved list through connections() and never asks a host for state", async () => {
  const bridge = fixture();
  state.bridge = bridge;
  const view = render(<Probe />);
  await waitFor(() => expect(view.getByTestId("probe").getAttribute("data-status")).toBe("ready"));
  expect(view.getByTestId("probe").textContent).toBe("Stockroom,Daybook");
  expect(bridge.connections).toHaveBeenCalled();
  expect(bridge.hostState).not.toHaveBeenCalled();
});

it("reports a failed read as unavailable and keeps the host out of it", async () => {
  const bridge = fixture();
  bridge.connections = vi.fn(async () => {
    throw new Error("secure storage");
  });
  state.bridge = bridge;
  const view = render(<Probe />);
  await waitFor(() =>
    expect(view.getByTestId("probe").getAttribute("data-status")).toBe("unavailable"),
  );
  expect(bridge.hostState).not.toHaveBeenCalled();
});

it("renders nothing while the first read is running, so a developer sees no layout jump", () => {
  const bridge = fixture();
  state.bridge = bridge;
  const view = render(<SharedWithYouSection />);
  expect(view.container.textContent).toBe("");
  expect(bridge.hostState).not.toHaveBeenCalled();
});

it("renders nothing when this device has no apps shared with it", async () => {
  const bridge = fixture();
  bridge.connections = vi.fn(async () => []);
  state.bridge = bridge;
  const view = render(<SharedWithYouSection />);
  await waitFor(() => expect(bridge.connections).toHaveBeenCalled());
  expect(view.container.textContent).toBe("");
});

it("names the section and states that the project stays with its owner", async () => {
  state.bridge = fixture();
  const view = render(<SharedWithYouSection />);
  expect(await view.findByText("Shared with you")).toBeTruthy();
  expect(
    view.getByText(
      "Apps other people shared with this device. You can use them; their projects stay with their owner.",
    ),
  ).toBeTruthy();
});

it("routes a tap to the app-only viewer with the saved connection as a lookup key", async () => {
  state.bridge = fixture();
  const view = render(<SharedWithYouSection />);
  fireEvent.click(await view.findByRole("button", { name: "Open Stockroom" }));
  expect(state.pushed).toEqual([{ pathname: "/viewer", params: { open: "shared-1" } }]);
});

it("expands all shared apps within Library and opens the exact selected app", async () => {
  const bridge = fixture();
  bridge.connections = vi.fn(async () =>
    Array.from({ length: 9 }, (_, index) => ({
      connectionId: `shared-${index}`,
      label: `App ${index}`,
    })),
  );
  state.bridge = bridge;
  const view = render(<SharedWithYouSection />);
  fireEvent.click(await view.findByTestId("shared-with-you-see-all"));
  expect(state.pushed).toEqual([]);
  expect(view.getAllByRole("button", { name: /^Open App/ })).toHaveLength(9);
  expect(view.queryByTestId("shared-with-you-see-all")).toBeNull();
  fireEvent.change(view.getByRole("textbox", { name: "Search shared apps" }), {
    target: { value: "App 8" },
  });
  await waitFor(() => expect(view.getAllByRole("button", { name: /^Open App/ })).toHaveLength(1));
  fireEvent.click(view.getByRole("button", { name: "Open App 8" }));
  expect(state.pushed).toEqual([{ pathname: "/viewer", params: { open: "shared-8" } }]);
  expect(bridge.hostState).not.toHaveBeenCalled();
});

it("pins and unpins a shared app through the same client-local preference the viewer uses", async () => {
  state.bridge = fixture();
  const view = render(<SharedWithYouSection />);
  await view.findByRole("button", { name: "Open Stockroom" });
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu-pin"));
  expect(useAppLibraryPins.getState().pinnedConnectionIds).toEqual(["shared-1"]);
  await waitFor(() => expect(view.getByTestId("shared-app-shared-1-pin")).toBeTruthy());
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-1-menu-pin"));
  expect(useAppLibraryPins.getState().pinnedConnectionIds).toEqual([]);
});

it("opens About in a dismissible panel without opening the app or contacting its host", async () => {
  state.bridge = fixture();
  const view = render(<SharedWithYouSection />);
  await view.findByRole("button", { name: "Open Stockroom" });
  fireEvent.click(view.getByTestId("shared-app-shared-2-menu"));
  fireEvent.click(view.getByTestId("shared-app-shared-2-menu-about"));
  const dialog = within(view.getByRole("dialog"));
  expect(dialog.getByText("Daybook")).toBeTruthy();
  expect(dialog.getByText("App-only access")).toBeTruthy();
  expect(
    dialog.getByText(/You can use this app\. Its project, files and developer tools/),
  ).toBeTruthy();
  expect(view.getByTestId("shared-with-you").contains(view.getByRole("dialog"))).toBe(false);
  expect(state.bridge.hostState).not.toHaveBeenCalled();
  expect(state.bridge.open).not.toHaveBeenCalled();
  expect(state.pushed).toEqual([]);
  fireEvent.click(dialog.getByRole("button", { name: "Close" }));
  expect(view.queryByRole("dialog")).toBeNull();
  fireEvent.click(view.getByRole("button", { name: "Open Stockroom" }));
  expect(state.pushed).toEqual([{ pathname: "/viewer", params: { open: "shared-1" } }]);
});

it("routes a saved shared app on Android through the same host-authorized viewer", async () => {
  state.platform = "android";
  state.bridge = fixture();
  const view = render(<SharedWithYouSection />);
  const open = await view.findByRole("button", { name: "Open Stockroom" });
  expect(view.queryByTestId("shared-with-you-phone-gate")).toBeNull();
  expect(open.getAttribute("aria-disabled")).not.toBe("true");
  fireEvent.click(open);
  expect(state.pushed).toEqual([{ pathname: "/viewer", params: { open: "shared-1" } }]);
});
describe("shared app initials", () => {
  it("takes the first letter of each of the first two words", () => {
    expect(sharedAppInitials("Signal Bench")).toBe("SB");
    expect(sharedAppInitials("Field Notes")).toBe("FN");
  });
  it("keeps one letter for a single word", () => {
    expect(sharedAppInitials("Stockroom")).toBe("S");
    expect(sharedAppInitials("Stockroom ")).toBe("S");
  });
  it("ignores extra words past the second", () => {
    expect(sharedAppInitials("Signal Bench coastal survey team")).toBe("SB");
  });
  it("never splits a grapheme", () => {
    // A combining mark stays attached to its base letter rather than becoming its own letter.
    expect(sharedAppInitials("e\u0301clair vsp")).toBe("EV");
    // A surrogate pair is one letter, not two.
    expect(sharedAppInitials("\uD83D\uDE80 Signal")).toBe("\uD83D\uDE80S");
  });
  it("falls back to a letter when there is nothing to take", () => {
    expect(sharedAppInitials("   ")).toBe("L");
  });
});

it("refreshes the saved Library list when enrollment or account restoration changes it", async () => {
  const api = fixture();
  let changed!: () => void;
  const disposed = vi.fn();
  api.onConnectionsChanged = (listener) => {
    changed = listener;
    return disposed;
  };
  state.bridge = api;
  const view = render(<Probe />);
  await waitFor(() => expect(view.getByTestId("probe").textContent).toContain("Stockroom"));
  vi.mocked(api.connections).mockResolvedValue([
    { connectionId: "restored", label: "Restored app" },
  ]);
  changed();
  await waitFor(() => expect(view.getByTestId("probe").textContent).toBe("Restored app"));
  expect(api.hostState).not.toHaveBeenCalled();
  view.unmount();
  expect(disposed).toHaveBeenCalledOnce();
});
