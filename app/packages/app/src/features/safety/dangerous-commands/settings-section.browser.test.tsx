import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DangerousCommandPolicySnapshot } from "@getpaseo/protocol/dangerous-commands";
import type { DangerousCommandPolicyClient } from "./settings-section";

function snapshot(
  overrides: Partial<DangerousCommandPolicySnapshot> = {},
): DangerousCommandPolicySnapshot {
  return {
    effectiveMode: "floor",
    savedMode: "floor",
    allowRules: [],
    fileState: "ok",
    environmentOverride: null,
    ...overrides,
  };
}

const fixture = vi.hoisted(() => ({
  supported: true,
  owner: true,
  confirmResult: true,
  confirm: vi.fn(),
  state: null as unknown,
  set: vi.fn(),
  get: vi.fn(),
}));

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
  useHostRuntimeClient: () => ({ dangerousCommandPolicy: { get: fixture.get, set: fixture.set } }),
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
vi.mock("@/components/settings/headings/settings-info-tip", () => ({
  SettingsInfoTip: ({ info, testID }: { info: string; testID?: string }) => (
    <span data-testid={testID} title={info} />
  ),
}));
vi.mock("@/components/settings/row-label", () => ({
  SettingsRowTitle: ({ label, accessory }: { label: string; accessory?: React.ReactNode }) => (
    <div>
      {label}
      {accessory}
    </div>
  ),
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

import { DangerousCommandPolicySettingsSection } from "./settings-section";

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function render(serverId = "host-a") {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<DangerousCommandPolicySettingsSection serverId={serverId} />);
  });
}

function cleanup() {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
}

function toggle(): HTMLButtonElement {
  return container!.querySelector('[data-testid="dangerous-command-toggle"]')!;
}

function text(testId: string): string | null {
  return container!.querySelector(`[data-testid="${testId}"]`)?.textContent ?? null;
}

beforeEach(() => {
  fixture.supported = true;
  fixture.owner = true;
  fixture.confirmResult = true;
  fixture.confirm.mockReset();
  fixture.get.mockReset();
  fixture.set.mockReset();
  fixture.get.mockResolvedValue({ policy: snapshot() });
  fixture.set.mockResolvedValue({ policy: snapshot({ effectiveMode: "off", savedMode: "off" }) });
});

afterEach(cleanup);

describe("dangerous command policy setting", () => {
  it("shows the check on in one line, with examples behind the info tip", async () => {
    await render();
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    expect(toggle().disabled).toBe(false);
    expect(text("dangerous-command-description")).toBe("dangerousCommands.hint");
    expect(text("dangerous-command-status")).toBeNull();
    expect(
      container!.querySelector('[data-testid="dangerous-command-info"]')?.getAttribute("title"),
    ).toBe("dangerousCommands.examples");
  });

  it("confirms before turning the check off, and sends the one mode the host accepts", async () => {
    await render();
    await act(async () => toggle().click());
    expect(fixture.confirm).toHaveBeenCalledTimes(1);
    expect(fixture.set).toHaveBeenCalledWith("off");
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(text("dangerous-command-description")).toBe("dangerousCommands.status.off");
    expect(text("dangerous-command-status")).toBeNull();
  });

  it("keeps the check on when the confirmation is cancelled", async () => {
    fixture.confirmResult = false;
    await render();
    await act(async () => toggle().click());
    expect(fixture.set).not.toHaveBeenCalled();
    expect(toggle().getAttribute("aria-checked")).toBe("true");
  });

  it("turns the check back on without a confirmation", async () => {
    fixture.get.mockResolvedValue({ policy: snapshot({ effectiveMode: "off", savedMode: "off" }) });
    fixture.set.mockResolvedValue({ policy: snapshot() });
    await render();
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    await act(async () => toggle().click());
    expect(fixture.confirm).not.toHaveBeenCalled();
    expect(fixture.set).toHaveBeenCalledWith("floor");
    expect(toggle().getAttribute("aria-checked")).toBe("true");
  });

  it("disables the switch and names the environment variable that decides", async () => {
    fixture.get.mockResolvedValue({
      policy: snapshot({ effectiveMode: "off", environmentOverride: "off" }),
    });
    await render();
    expect(toggle().disabled).toBe(true);
    expect(text("dangerous-command-description")).toBe("dangerousCommands.status.off");
    expect(text("dangerous-command-status")).toBe("dangerousCommands.status.environmentOff");
  });

  it("keeps an unreadable file's check on and shows no writable switch", async () => {
    fixture.get.mockResolvedValue({
      policy: snapshot({ savedMode: null, fileState: "unreadable" }),
    });
    await render();
    expect(toggle().disabled).toBe(true);
    expect(text("dangerous-command-status")).toBe("dangerousCommands.status.unreadable");
  });

  it("reports a refused save, shows its diagnostic code, then resyncs on retry", async () => {
    fixture.set.mockRejectedValue({ code: "DANGEROUS_COMMAND_POLICY_SAVE_FAILED" });
    fixture.get.mockResolvedValueOnce({ policy: snapshot() });
    await render();
    await act(async () => toggle().click());
    expect(text("dangerous-command-failure-code")).toBe("DANGEROUS_COMMAND_POLICY_SAVE_FAILED");
    expect(text("dangerous-command-status")).toBe("dangerousCommands.status.saveFailed");
    expect(toggle().getAttribute("aria-checked")).toBe("true");
    const readsAfterFailure = fixture.get.mock.calls.length;
    fixture.get.mockResolvedValue({ policy: snapshot() });
    await act(async () => {
      container!
        .querySelector("button:not([role=switch])")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(fixture.get.mock.calls.length).toBeGreaterThan(readsAfterFailure);
    expect(text("dangerous-command-failure-code")).toBeNull();
  });

  it("reports an unreachable host with a diagnostic code", async () => {
    fixture.get.mockRejectedValue(new Error("disconnected"));
    await render();
    expect(text("dangerous-command-failure-code")).toBe("DANGEROUS_COMMAND_POLICY_UNAVAILABLE");
  });

  it("renders nothing for a Viewer or an older host", async () => {
    fixture.owner = false;
    await render();
    expect(container!.querySelector('[data-testid="dangerous-command-settings"]')).toBeNull();
    cleanup();
    fixture.owner = true;
    fixture.supported = false;
    await render();
    expect(container!.querySelector('[data-testid="dangerous-command-settings"]')).toBeNull();
  });
});

/** Type-only use keeps the client contract honest without a socket. */
export type ClientContract = DangerousCommandPolicyClient;
