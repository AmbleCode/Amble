import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { page } from "vitest/browser";
import { afterEach, expect, test, vi } from "vitest";
import type { Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => {
  const network = { interfaceName: "Ethernet", address: "192.168.1.3" };
  const off = {
    saved: { enabled: false },
    effective: null,
    active: false,
    locked: false,
    restartRequired: false,
    defaulted: false,
    choices: [network],
  };
  const on = {
    ...off,
    saved: { enabled: true, ...network, port: 6792 },
    effective: { ...network, port: 6792 },
    active: true,
  };
  const overlay = {
    interfaceName: "Tailscale",
    address: "100.101.102.103",
    enabled: true,
    applied: true,
    active: true,
  };
  return {
    network,
    off,
    on,
    overlay,
    relayOn: true,
    owner: { lanState: vi.fn(), saveLan: vi.fn(), saveOverlay: vi.fn() },
    preview: { lanState: vi.fn(), saveLan: vi.fn() },
    setRelay: vi.fn(),
  };
});

vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  const current = () => darkTheme as Theme;
  return {
    StyleSheet: {
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: Theme) => Record<string, unknown>)) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(current())[String(key)] })
          : styles,
    },
    useUnistyles: () => ({ theme: current(), rt: {} }),
    withUnistyles:
      (Component: React.ElementType, map?: (theme: Theme) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) =>
        React.createElement(Component, { ...props, ...map?.(current()), ...uniProps?.(current()) }),
  };
});
vi.mock("react-i18next", async () => {
  const { en } = await import("@/i18n/resources/en");
  const { deviceListResources } = await import("@/i18n/resources/device-list");
  const { remoteViewingAllowanceResources } =
    await import("@/i18n/resources/remote-viewing-allowance");
  const resources = {
    ...en,
    deviceList: deviceListResources.en,
    remoteViewingAllowance: remoteViewingAllowanceResources.en,
  };
  const t = (key: string, options?: { defaultValue?: string }) => {
    const value = key
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], resources);
    return typeof value === "string" ? value : (options?.defaultValue ?? key);
  };
  return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init() {} } };
});
vi.mock("@/features/pairing/pair-device", async () => ({
  ...(await import("@/features/pairing/pair-device/host-network")),
  ...(await import("@/features/pairing/pair-device/connection-settings")),
  ...(await import("@/features/pairing/pair-device/self-hosted-link")),
}));
vi.mock("@/features/pairing/pair-device/use-remote-paired-devices", () => ({
  useRemotePairedDevices: () => ({
    connected: true,
    allowed: false,
    supported: false,
    services: null,
    accountGeneration: 0,
  }),
}));
vi.mock("@/features/pairing/pair-device/owner-overlay-adapter", () => ({
  OwnerOverlayAdapterPicker: () => null,
}));
vi.mock("@/features/pairing/pair-device/owner-lan-pin-panel", () => ({
  OwnerLanPinPanel: () => null,
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => fixture.preview,
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ remoteOwner: fixture.owner, clientPreview: fixture.preview }),
  isElectronRuntime: () => false,
  isElectronRuntimeMac: () => false,
  getDesktopWindowChromeMode: () => null,
  getInstalledDesktopAppVersion: () => null,
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: "host" }),
  useLocalDaemonServerId: () => "host",
  useIsLocalDaemon: () => true,
}));
vi.mock("@/desktop/daemon/desktop-daemon", () => ({ restartDesktopDaemon: vi.fn() }));
vi.mock("@/hooks/use-app-visible", () => ({ useAppVisible: () => true }));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: undefined, patchConfig: vi.fn() }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeActiveConnection: () => [],
  useHostRuntimeIsConnected: () => [],
  isHostRuntimeConnected: () => null,
  useHostRuntimeConnectionStatus: () => [],
  getHostRuntimeStore: () => null,
  useHosts: () => [],
  useHostRuntimeClient: () => ({
    getDaemonStatus: async () => ({
      relay: {
        enabled: fixture.relayOn,
        state: fixture.relayOn ? "connected" : "off",
        isDefaultEndpoint: true,
      },
    }),
    patchDaemonConfig: fixture.setRelay,
  }),
  useHostRuntimeSnapshot: () => ({ connectionStatus: "online" }),
}));
vi.mock("@/stores/session-store", () => ({
  selectAgentTimelineState: () => null,
  getSessionAgentBase: () => null,
  useSessionStore: (select: (state: object) => unknown) =>
    select({ sessions: { host: { serverInfo: { features: { relayControls: true } } } } }),
}));
vi.mock("@/features/account-billing/onboarding-plan-gate", () => ({
  useRelayNeedsPaidPlan: () => false,
}));
vi.mock("@/devices/pair-device-section", () => ({
  CONNECTIVITY_DOCS_URL: "https://example.test/connectivity",
}));
vi.mock("@/devices/relay-server-sheet", () => ({ RelayServerSheet: () => null }));

import { SettingsCard, SettingsDetailRow, SettingsSection } from "@/components/settings";
import { useHostNetworkScope } from "@/features/pairing/pair-device";
import { WaysToConnectRow } from "./ways-to-connect-row";

const noop = () => {};

/** The Access card as the Devices page composes it. */
function AccessCard() {
  const network = useHostNetworkScope("host");
  return (
    <SettingsSection title="Access">
      <SettingsCard>
        <SettingsDetailRow label="Host password" summary="Off" onPress={noop} />
        <WaysToConnectRow serverId="host" network={network} relaySwitch />
      </SettingsCard>
    </SettingsSection>
  );
}

afterEach(() => {
  fixture.relayOn = true;
  vi.clearAllMocks();
});

async function mount(width: number, run: () => Promise<void>) {
  vi.stubGlobal("React", React);
  await page.viewport(width, 780);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  Object.assign(container.style, { padding: "16px", background: "#151616", display: "flow-root" });
  document.body.appendChild(container);
  const root = createRoot(container);
  const client = new QueryClient();
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <AccessCard />
        </QueryClientProvider>,
      ),
    );
    await run();
  } finally {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
  }
}

const shot = (name: string) =>
  page
    .elementLocator(document.body.lastElementChild!)
    .screenshot({ path: `__screenshots__/${name}.png` });
const ways = (summary: string) =>
  page.getByRole("button", { name: `Ways to connect, ${summary}`, exact: true });
const nearby = () => page.getByRole("switch", { name: "Enable nearby full host access" });

function expectNoWrites() {
  expect(fixture.owner.saveLan).not.toHaveBeenCalled();
  expect(fixture.owner.saveOverlay).not.toHaveBeenCalled();
  expect(fixture.preview.saveLan).not.toHaveBeenCalled();
  expect(fixture.setRelay).not.toHaveBeenCalled();
}

test.each([
  { name: "desktop", width: 900 },
  { name: "phone", width: 390 },
])("names the ways that are on and opens them ($name)", async ({ name, width }) => {
  fixture.owner.lanState.mockResolvedValue({ ...fixture.on, overlay: fixture.overlay });
  fixture.preview.lanState.mockResolvedValue(fixture.off);
  await mount(width, async () => {
    await expect.element(ways("Relay · Local · Tailscale")).toBeVisible();
    expect(nearby().query()).toBeNull();
    await shot(`ways-row-${name}`);
    await act(async () => ways("Relay · Local · Tailscale").click());
    await expect.element(nearby()).toBeVisible();
    await expect.element(page.getByText("Local", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Remote", { exact: true })).toBeVisible();
    await expect.element(page.getByRole("switch", { name: "Relay on" })).toBeVisible();
    await expect
      .element(page.getByRole("switch", { name: "Enable overlay reconnect" }))
      .toBeVisible();
    await expect.element(page.getByRole("link", { name: /connectivity/i })).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await shot(`ways-open-${name}`);
    expectNoWrites();
  });
});

test("says Off when nothing is on, and keeps an unsaved choice across closing", async () => {
  fixture.relayOn = false;
  fixture.owner.lanState.mockResolvedValue(fixture.off);
  fixture.preview.lanState.mockResolvedValue(fixture.off);
  await mount(390, async () => {
    await expect.element(ways("Off")).toBeVisible();
    await shot("ways-row-off-phone");
    await act(async () => ways("Off").click());
    await expect.element(nearby()).toHaveAttribute("aria-checked", "false");
    await act(async () => nearby().click());
    await act(async () => ways("Off").click());
    await act(async () => ways("Off").click());
    await expect.element(nearby()).toHaveAttribute("aria-checked", "true");
    expectNoWrites();
  });
});
