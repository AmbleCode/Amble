import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENT_PROTECTION_KEYS, type AgentProtections } from "@getpaseo/protocol/agent-protections";

const fixture = vi.hoisted(() => {
  const get = vi.fn();
  const set = vi.fn();
  return {
    supported: true,
    owner: true,
    confirmResult: true,
    confirm: vi.fn(),
    get,
    set,
    // One stable object, as the host runtime returns: a new one per render would refetch.
    client: { agentProtections: { get, set } },
  };
});

vi.mock("@/runtime/host-features", () => ({
  hostSupportsFeature: () => fixture.supported,
  selectHostFeature: () => fixture.supported,
  useHostFeature: () => fixture.supported,
  useHostFeatureAvailability: () => fixture.supported,
  useHostFeatureMap: () => ({}),
  useHostFeatureAvailabilityMap: () => ({}),
  onOnlineHostFeaturesChange: () => () => {},
}));
vi.mock("@/runtime/host-runtime", () => ({
  shouldShowHostRuntimeConnectionWarning: () => false,
  isHostRuntimeConnected: () => true,
  isHostRuntimeDirectoryLoading: () => false,
  buildRoutedProbeClientConfig: async () => ({}),
  HostRuntimeController: function HostRuntimeController() {},
  readInitialDaemonConnectionHint: () => null,
  hasConfiguredLocalDaemonOverride: () => false,
  HostRuntimeStore: function HostRuntimeStore() {},
  installHostRuntimeStore: () => {},
  getHostRuntimeStore: () => ({}),
  getHostRuntimeConnectionStatusSince: () => null,
  HostRuntimeStoreProvider: ({ children }: { children?: React.ReactNode }) => children,
  useHostRuntimeStore: () => ({}),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatus: () => "online",
  useHostRuntimeConnectionStatuses: () => ({}),
  useHostsOnFirstConnection: () => new Set(),
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => ({}),
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeHelloRejection: () => null,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHosts: () => [],
  useHostRegistryStatus: () => "ready",
  useHostRegistryLoaded: () => true,
  useHostConfirmation: () => ({}),
  useHostMutations: () => ({}),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        "host-a": {
          serverInfo: { permissions: fixture.owner ? ["daemon.manage"] : ["workspace.read"] },
        },
      },
    }),
  resolveWorkspaceBranch: () => null,
  normalizeWorkspaceDescriptor: (d: unknown) => d,
  normalizeProjectDescriptor: (d: unknown) => d,
  getSessionAgentBase: () => null,
  toDaemonServerInfo: (s: unknown) => s,
  hasRestoredCachedTimeline: () => false,
  selectAgentLoadingWait: () => null,
  selectAgentTimelineState: () => null,
  selectAgentSentMessages: () => [],
  selectAgentTurnPresentation: () => null,
  selectAgentTimelineTurnPresentation: () => null,
  selectAgentUnsettledTurn: () => null,
  useWorkspaceRestoreStatus: () => null,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: (input: unknown) => {
    fixture.confirm(input);
    return Promise.resolve(fixture.confirmResult);
  },
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  SettingsBlock: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    disabled,
    onValueChange,
    testID,
  }: {
    value: boolean;
    disabled?: boolean;
    onValueChange?: (value: boolean) => void;
    testID?: string;
  }) => {
    const onClick = React.useCallback(() => onValueChange?.(!value), [onValueChange, value]);
    return (
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-disabled={disabled ? "true" : "false"}
        data-testid={testID}
        disabled={disabled}
        onClick={onClick}
      />
    );
  },
}));
vi.mock("@/styles/settings", () => ({
  settingsStyles: {
    card: {},
    row: {},
    rowBorder: {},
    rowContent: {},
    rowTitle: {},
    rowHint: {},
    rowError: {},
    diagnosticCode: {},
  },
}));

import { AgentProtectionsSettingsSection } from "./settings-section";

/** An Owner with every stricter rule turned on. */
const EVERY_PROTECTION_ON = Object.fromEntries(
  AGENT_PROTECTION_KEYS.map((key) => [key, true]),
) as AgentProtections;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<AgentProtectionsSettingsSection serverId="host-a" />);
  });
}

function cleanup() {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
}

function toggle(key: string): HTMLButtonElement {
  return container!.querySelector(`[data-testid="agent-protection-${key}"]`)!;
}

function status(): string | null {
  return container!.querySelector('[data-testid="agent-protections-status"]')?.textContent ?? null;
}

beforeEach(() => {
  fixture.supported = true;
  fixture.owner = true;
  fixture.confirmResult = true;
  fixture.confirm.mockReset();
  fixture.get.mockReset();
  fixture.set.mockReset();
  fixture.get.mockResolvedValue({ protections: EVERY_PROTECTION_ON });
  fixture.set.mockImplementation(async (changes: object) => ({
    protections: { ...EVERY_PROTECTION_ON, ...changes },
  }));
});

afterEach(cleanup);

describe("agent protections setting", () => {
  it("shows every protection on", async () => {
    await render();
    for (const key of AGENT_PROTECTION_KEYS) {
      expect(toggle(key).getAttribute("aria-checked")).toBe("true");
      expect(toggle(key).disabled).toBe(false);
    }
    expect(status()).toBeNull();
  });

  it.each(AGENT_PROTECTION_KEYS)("warns before turning %s off and changes only it", async (key) => {
    await render();
    await act(async () => toggle(key).click());
    expect(fixture.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: `agentProtections.items.${key}.warning`,
        destructive: true,
      }),
    );
    expect(fixture.set).toHaveBeenCalledWith({ [key]: false });
    for (const other of AGENT_PROTECTION_KEYS) {
      expect(toggle(other).getAttribute("aria-checked")).toBe(String(other !== key));
    }
  });

  it("keeps a protection on when the warning is cancelled", async () => {
    fixture.confirmResult = false;
    await render();
    await act(async () => toggle("manageOwnAgentsOnly").click());
    expect(fixture.set).not.toHaveBeenCalled();
    expect(toggle("manageOwnAgentsOnly").getAttribute("aria-checked")).toBe("true");
  });

  it("turns a protection back on without a warning", async () => {
    fixture.get.mockResolvedValue({
      protections: { ...EVERY_PROTECTION_ON, protectOwnerSchedules: false },
    });
    await render();
    await act(async () => toggle("protectOwnerSchedules").click());
    expect(fixture.confirm).not.toHaveBeenCalled();
    expect(fixture.set).toHaveBeenCalledWith({ protectOwnerSchedules: true });
    expect(toggle("protectOwnerSchedules").getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the previous setting when saving fails", async () => {
    fixture.set.mockRejectedValue(new Error("refused"));
    await render();
    await act(async () => toggle("limitHelperFreedom").click());
    expect(toggle("limitHelperFreedom").getAttribute("aria-checked")).toBe("true");
    expect(status()).toBe("agentProtections.status.saveFailed");
  });

  it("shows protected, unchangeable switches when the host cannot be read", async () => {
    fixture.get.mockRejectedValue(new Error("disconnected"));
    await render();
    for (const key of AGENT_PROTECTION_KEYS) {
      expect(toggle(key).getAttribute("aria-checked")).toBe("true");
      expect(toggle(key).disabled).toBe(true);
    }
    expect(status()).toBe("agentProtections.status.failed");
    fixture.get.mockResolvedValue({ protections: EVERY_PROTECTION_ON });
    await act(async () => {
      container!.querySelector<HTMLButtonElement>("button:not([role=switch])")!.click();
    });
    expect(status()).toBeNull();
    expect(toggle("limitHelperFreedom").disabled).toBe(false);
  });

  it.each([
    ["someone who is not the owner", { owner: false }],
    ["an older host", { supported: false }],
  ])("renders nothing for %s", async (_name, change) => {
    Object.assign(fixture, change);
    await render();
    expect(container!.textContent).toBe("");
    expect(fixture.get).not.toHaveBeenCalled();
  });
});
