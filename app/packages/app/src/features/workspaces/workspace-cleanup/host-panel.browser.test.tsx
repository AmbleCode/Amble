import { createElement, type ElementType } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { WorkspaceCleanupCandidate } from "@getpaseo/protocol/workspace-cleanup";
import { type Theme } from "@/styles/theme";
import { HostWorkspaceCleanupPanel } from "./host-panel";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    typeof values?.defaultValue === "string" ? values.defaultValue : key;
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const state = vi.hoisted(() => ({
  supported: true,
  connected: true,
  scan: vi.fn(),
  remove: vi.fn(),
  cancel: vi.fn(),
  subscribe: vi.fn(),
}));

vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => null,
  isElectronRuntime: () => false,
  isElectronRuntimeMac: () => false,
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => state.supported,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () =>
    state.connected
      ? {
          scanWorkspaceCleanup: state.scan,
          removeWorkspaceCleanup: state.remove,
          cancelWorkspaceCleanup: state.cancel,
          onWorkspaceCleanupProgress: state.subscribe,
        }
      : null,
  useHostRuntimeIsConnected: () => state.connected,
  useHosts: () => [{ serverId: "h1", label: "Studio Mac", hostname: "studio.local" }],
}));
vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const theme = () => themes.darkTheme;
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    }),
    UnistylesRuntime: { themeName: "dark" },
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      create: (styles: Record<string, unknown> | ((value: Theme) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => Reflect.get(styles(theme()), key) })
          : styles,
    },
  };
});

afterEach(() => {
  cleanup();
  state.supported = true;
  state.connected = true;
  state.scan.mockReset();
  state.remove.mockReset();
  state.cancel.mockReset();
  state.subscribe.mockReset();
});

const rows: WorkspaceCleanupCandidate[] = [
  {
    workspaceId: "w-a",
    projectId: "p1",
    projectName: "Shop",
    workspaceName: "Billing retry",
    branch: "topic/a",
    workspaceKind: "worktree",
    diskRemovable: true,
    tier: "ready",
    blockers: [],
    reviewNotices: [],
    reasons: ["inactive", "clean", "merged-review"],
    size: { status: "measured", bytes: 1024, bounded: false },
    git: { state: "clean", review: "merged", ahead: 0, behind: 0, checkedAt: null },
    agents: { running: 0, lastActivityAt: null },
    activity: { state: "known", activeTerminals: 0, setupRunning: false },
    lastActivityAt: null,
    idleDays: 40,
    createdAt: null,
    fingerprint: "f-w-a",
  },
];

test("binds the existing host client and dispatches the reviewed selection", async () => {
  state.scan.mockResolvedValue({
    requestId: "scan",
    status: "ready",
    scannedAt: "2026-10-20T12:00:00.000Z",
    candidates: rows,
    errors: [],
    truncated: false,
    error: null,
  });
  state.remove.mockResolvedValue({
    requestId: "remove",
    scannedAt: "2026-10-20T12:00:00.000Z",
    results: [],
    summary: { removed: 0, failed: 0, unknown: 0 },
    cancelled: false,
  });
  state.subscribe.mockReturnValue(() => undefined);
  const view = render(
    <HostWorkspaceCleanupPanel serverId="h1" projectId="p1" workspaceId="w-a" active />,
  );
  await waitFor(() => expect(view.getByText("Studio Mac")).toBeTruthy());
  await waitFor(() => expect(view.getByLabelText(/Shop, Billing retry/)).toBeTruthy());
  expect(view.getByText(/Current workspace/)).toBeTruthy();
  fireEvent.click(view.getByLabelText(/Shop, Billing retry/));
  fireEvent.click(view.getByRole("button", { name: "Review 1 selected" }));
  fireEvent.click(view.getByRole("button", { name: "Remove 1 workspaces" }));
  await waitFor(() => expect(state.remove).toHaveBeenCalledTimes(1));
  expect(state.remove.mock.calls[0]?.[0]).toEqual({
    requestId: expect.any(String),
    confirm: true,
    selections: [{ workspaceId: "w-a", fingerprint: "f-w-a" }],
  });
});

test("an older host or a disconnected computer never calls the client", async () => {
  state.supported = false;
  const unsupported = render(<HostWorkspaceCleanupPanel serverId="h1" projectId="p1" active />);
  expect(unsupported.getByText(/needs a newer Amble host/)).toBeTruthy();
  unsupported.unmount();

  state.supported = true;
  state.connected = false;
  const disconnected = render(<HostWorkspaceCleanupPanel serverId="h1" projectId="p1" active />);
  expect(disconnected.getByText(/This computer is disconnected/)).toBeTruthy();
  expect(state.scan).not.toHaveBeenCalled();
});
