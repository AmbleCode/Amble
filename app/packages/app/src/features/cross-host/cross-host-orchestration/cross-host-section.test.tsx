/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));

const t = (key: string) => key;
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t }),
}));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType) => Component,
  };
});

const { hosts, peer, peerConfig, patchConfig, toast, policy } = vi.hoisted(() => ({
  policy: { supported: false },
  peerConfig: { features: { peerCoordination: true } },
  patchConfig: vi.fn(async () => {}),
  toast: { show: vi.fn() },
  peer: {
    open: vi.fn(async () => ({ ok: true, value: {} })),
    accept: vi.fn(async () => ({ ok: true, value: { accepted: true } })),
    decline: vi.fn(async () => ({ ok: true })),
    remove: vi.fn(async () => ({ ok: true })),
    list: vi.fn(async (_serverId: string) => ({
      ok: true,
      value: [{ peerServerId: "windows-1", state: "connected", requestedAt: 1 }],
    })),
    listAudit: vi.fn(async () => ({ ok: true, value: [] })),
  },
  hosts: [
    { serverId: "mac-1", label: "Mac", hostname: null },
    { serverId: "windows-1", label: "Windows", hostname: null },
  ],
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => hosts,
  useHostRuntimeConnectionStatuses: (serverIds: readonly string[]) =>
    new Map(serverIds.map((serverId) => [serverId, "online"])),
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeatureMap: (serverIds: readonly string[]) =>
    new Map(serverIds.map((id) => [id, policy.supported])),
}));

vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => toast };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: peerConfig, patchConfig }),
}));
vi.mock("@/features/cross-host/peer-coordination/use-peer-connection", () => ({
  usePeerConnections: () => peer,
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: undefined,
    isLoading: false,
    isFetching: false,
    isRefreshing: false,
    error: null,
    supportsSnapshot: false,
    refresh: async () => {},
    refetchIfStale: () => {},
  }),
}));

vi.mock("@/components/combined-model-selector", () => ({
  CombinedModelSelector: () => null,
}));

vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    testID,
    value,
    onValueChange,
  }: {
    testID?: string;
    value: boolean;
    onValueChange?: (next: boolean) => void;
  }) => {
    const handleClick = React.useCallback(() => onValueChange?.(!value), [onValueChange, value]);
    return (
      <button type="button" data-testid={testID} data-value={String(value)} onClick={handleClick} />
    );
  },
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    disabled,
  }: {
    disabled?: boolean;
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));

vi.mock("./cross-host-task-sheet", () => ({
  CrossHostTaskSheet: ({ eligibleServerIds }: { eligibleServerIds: string[] }) => (
    <div data-testid="task-eligible">{eligibleServerIds.join(",")}</div>
  ),
}));
vi.mock("@/features/verification/two-machine-acceptance", () => ({
  TwoMachineAcceptancePanel: () => null,
}));

import { CrossHostOrchestrationSubsection } from "./cross-host-section";
import { useCrossHostOrchestrationStore } from "./store";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  peer.list.mockImplementation(async (serverId: string) => ({
    ok: true,
    value: [
      {
        peerServerId: serverId === "mac-1" ? "windows-1" : "mac-1",
        state: "connected",
        requestedAt: 1,
      },
    ],
  }));
  peerConfig.features.peerCoordination = true;
  policy.supported = false;
  useCrossHostOrchestrationStore.setState({ byPrimaryHost: {} });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.unstubAllGlobals();
});

function renderSection() {
  act(() => {
    root?.render(<CrossHostOrchestrationSubsection primaryServerId="mac-1" disabled={false} />);
  });
}

test("one approved device list replaces independent orchestration toggles", async () => {
  renderSection();
  await act(async () => {});
  expect(
    container?.querySelector('[data-testid="peer-connection-device-windows-1"]'),
  ).not.toBeNull();
  expect(container?.textContent?.split("Windows").length).toBe(2);
  expect(container?.querySelector('[data-testid="cross-host-toggle-windows-1"]')).toBeNull();
  await act(async () =>
    container?.querySelector<HTMLButtonElement>('[data-testid="cross-host-open-task"]')?.click(),
  );
  expect(container?.querySelector('[data-testid="task-eligible"]')?.textContent).toBe("windows-1");
  expect(peer.open).not.toHaveBeenCalled();
  expect(peer.accept).not.toHaveBeenCalled();
});

test("a revoked peer cannot open the task sheet from a stale connected row", async () => {
  renderSection();
  await act(async () => {});
  peer.list.mockResolvedValue({ ok: true, value: [] });
  await act(async () =>
    container?.querySelector<HTMLButtonElement>('[data-testid="cross-host-open-task"]')?.click(),
  );
  expect(container?.querySelector('[data-testid="task-eligible"]')).toBeNull();
  expect(
    container?.querySelector<HTMLButtonElement>('[data-testid="cross-host-open-task"]')?.disabled,
  ).toBe(true);
});

test("a one-sided approval does not enable Run", async () => {
  peer.list.mockImplementation(async (serverId: string) => ({
    ok: true,
    value: [
      {
        peerServerId: serverId === "mac-1" ? "windows-1" : "mac-1",
        state: serverId === "mac-1" ? "connected" : "pending",
        requestedAt: 1,
      },
    ],
  }));
  renderSection();
  await act(async () => {});
  expect(
    container?.querySelector<HTMLButtonElement>('[data-testid="cross-host-open-task"]')?.disabled,
  ).toBe(true);
});

test("disabled coordination cannot open task selection and diagnostics stay outside orchestration", async () => {
  peerConfig.features.peerCoordination = false;
  renderSection();
  await act(async () => {});
  const run = container?.querySelector<HTMLButtonElement>('[data-testid="cross-host-open-task"]');
  expect(run?.disabled).toBe(true);
  expect(container?.textContent).toContain("older hosts need peer approval");
  expect(container?.querySelector('[data-testid="two-machine-open-checks"]')).toBeNull();
  expect(container?.querySelector('[data-testid="cross-host-advanced"]')).toBeNull();
});

test("updated host appears without bilateral peer approval", async () => {
  policy.supported = true;
  peerConfig.features.peerCoordination = false;
  peer.list.mockResolvedValue({ ok: true, value: [] });
  renderSection();
  await act(async () => {});
  const run = container?.querySelector<HTMLButtonElement>('[data-testid="cross-host-open-task"]');
  expect(run?.disabled).toBe(false);
  await act(async () => run?.click());
  expect(container?.querySelector('[data-testid="task-eligible"]')?.textContent).toBe("windows-1");
  expect(peer.open).not.toHaveBeenCalled();
});

test("a late task preflight cannot open a sheet after the submenu is hidden", async () => {
  const show = (visible: boolean) =>
    root?.render(
      <PanelVisibilityProvider visible={visible}>
        <CrossHostOrchestrationSubsection primaryServerId="mac-1" disabled={false} />
      </PanelVisibilityProvider>,
    );
  await act(async () => show(true));
  let finish: (() => void) | undefined;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  peer.list.mockImplementation(async (serverId: string) => {
    if (serverId === "mac-1") await pending;
    return {
      ok: true,
      value: [
        {
          peerServerId: serverId === "mac-1" ? "windows-1" : "mac-1",
          state: "connected",
          requestedAt: 1,
        },
      ],
    };
  });
  act(() =>
    container?.querySelector<HTMLButtonElement>('[data-testid="cross-host-open-task"]')?.click(),
  );
  act(() => show(false));
  await act(async () => finish!());
  expect(container?.querySelector('[data-testid="task-eligible"]')).toBeNull();
  expect(peer.open).not.toHaveBeenCalled();
});
