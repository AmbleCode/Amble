import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { afterEach, expect, test, vi } from "vitest";
import type { Theme } from "@/styles/theme";

const device = vi.hoisted(() => ({
  lan: true,
  desktop: false,
  scanApi: true,
  dark: true,
  opened: [] as string[],
  locale: "en" as "en" | "fr",
  localDaemon: false,
  vpnBridge: false,
}));

vi.mock("react-native-svg", async () => {
  // @ts-expect-error Web-only SVG elements have no declaration file.
  const elements = await import("react-native-svg/lib/module/elements.web.js");
  return { ...elements, SvgXml: () => null };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (device.dark ? darkTheme : lightTheme) as Theme;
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
  const { phoneAuditResources } = await import("@/i18n/resources/phone-audit");
  const { deviceListResources } = await import("@/i18n/resources/device-list");
  const t = (key: string, options?: { defaultValue?: string }) => {
    const value = key
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], {
        ...en,
        phoneAudit: phoneAuditResources[device.locale],
        deviceList: deviceListResources[device.locale],
      });
    return typeof value === "string" ? value : (options?.defaultValue ?? key);
  };
  return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init() {} } };
});
vi.mock("@/hosts/add-host", () => ({
  useAddHost:
    ({ method }: { method: string }) =>
    () =>
      device.opened.push(method),
  canScanQr: () => device.scanApi,
  canSearchLocalNetwork: () => device.lan,
}));
vi.mock("@/features/account-billing/onboarding-plan-gate/hook", () => ({
  useRelayNeedsPaidPlan: () => false,
}));
vi.mock("@/devices/pair-device-section", () => ({
  CONNECTIVITY_DOCS_URL: "https://example.test/connectivity",
}));
vi.mock("@/devices/pair-device-modal", () => ({
  PairDeviceModal: ({ visible }: { visible: boolean }) =>
    visible ? <div data-testid="devices-relay-pairing">pairing code</div> : null,
}));

vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => device.localDaemon,
  useLocalDaemonServerId: () => null,
}));
vi.mock("@/desktop/host", () => ({
  isElectronRuntimeMac: () => false,
  getDesktopWindowChromeMode: () => null,
  getInstalledDesktopAppVersion: () => null,
  isElectronRuntime: () => device.desktop,
  getDesktopHost: () =>
    device.vpnBridge
      ? { remoteOwner: { lanState: vi.fn(), saveLan: vi.fn(), saveOverlay: vi.fn() } }
      : null,
}));
vi.mock("@/features/pairing/pair-device", () => ({
  ConnectionSettingsPanel: () => <div data-testid="vpn-controls">paired VPN controls</div>,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ children, testID }: { children: React.ReactNode; testID: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  FULL_SHEET_SNAP_POINTS: ["92%"],
  SHEET_HORIZONTAL_PADDING_SCALE: 6,
  SheetBackground: () => null,
  SheetHandle: () => null,
  InlineHeaderView: () => null,
  SheetHeaderView: () => null,
  SheetHeaderSubtitle: () => null,
}));

import { WaysToConnect } from "@/devices/ways-to-connect";

afterEach(() => {
  vi.restoreAllMocks();
  Object.assign(device, {
    lan: true,
    desktop: false,
    scanApi: true,
    dark: true,
    opened: [],
    locale: "en",
    localDaemon: false,
    vpnBridge: false,
  });
});

function cameras(...kinds: MediaDeviceKind[]) {
  vi.spyOn(navigator.mediaDevices, "enumerateDevices").mockResolvedValue(
    kinds.map((kind) => ({ kind, deviceId: "", groupId: "", label: "" }) as MediaDeviceInfo),
  );
}

async function mount(width: number, run: () => Promise<void>) {
  await page.viewport(width, 720);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.padding = "16px";
  container.style.background = device.dark ? "#151616" : "#f8faf9";
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<WaysToConnect serverId="host" />));
    await run();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
}

const row = (name: string) => page.getByRole("button", { name, exact: true });

test.each([
  { name: "desktop", width: 1024 },
  { name: "compact", width: 360 },
])("offers every way to connect, each with an outcome line ($name)", async ({ name, width }) => {
  cameras("videoinput");
  await mount(width, async () => {
    for (const label of [
      "Relay",
      "Scan QR code",
      "Nearby Search",
      "Paste pairing link",
      "Direct connection",
      "Your computers",
      "VPN or Tailscale",
    ])
      await expect.element(row(label)).toBeVisible();
    await expect
      .element(page.getByText("A code from your computer, local or remote."))
      .toBeVisible();
    await expect.element(page.getByText("A pairing link from your computer.")).toBeVisible();
    await expect.element(page.getByText("An address on this network.")).toBeVisible();
    await expect.element(page.getByText("Local", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Remote", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Find computers on your local network.")).toBeVisible();
    await expect.element(page.getByText("Find computers signed in to your account.")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `__screenshots__/ways-to-connect-${name}.png` });
    await act(async () => {
      await row("Scan QR code").click();
      await row("Nearby Search").click();
      await row("Direct connection").click();
      await row("Paste pairing link").click();
      await row("Your computers").click();
      await row("VPN or Tailscale").click();
    });
    expect(device.opened).toEqual(["scan", "nearby", "direct", "link", "computers", "direct"]);
  });
});

test("without a camera the scan row is hidden and Relay shows the code to scan instead", async () => {
  cameras("audioinput");
  await mount(1024, async () => {
    await expect.element(row("Your computers")).toBeVisible();
    expect(row("Scan QR code").query()).toBeNull();
    await page.screenshot({ path: "__screenshots__/ways-to-connect-no-camera.png" });
    await act(async () => row("Relay").click());
    await expect.element(page.getByTestId("devices-relay-pairing")).toBeVisible();
  });
});

test("a hosted browser cannot search the local network", async () => {
  device.lan = false;
  device.scanApi = false;
  await mount(360, async () => {
    await expect.element(row("Your computers")).toBeVisible();
    expect(row("Nearby Search").query()).toBeNull();
    expect(row("Scan QR code").query()).toBeNull();
    // Pasting a link and a direct address need no device capability.
    await expect.element(row("Paste pairing link")).toBeVisible();
    await expect.element(row("Direct connection")).toBeVisible();
    expect(row("Remote SSH").query()).toBeNull();
  });
});

test("Remote SSH is offered only in the desktop app", async () => {
  device.desktop = true;
  await mount(1024, async () => {
    await expect.element(row("Remote SSH")).toBeVisible();
    await act(async () => row("Remote SSH").click());
    expect(device.opened).toEqual(["ssh"]);
  });
});

test("the added rows use the chosen language", async () => {
  device.locale = "fr";
  cameras("videoinput");
  await mount(360, async () => {
    await expect.element(row("Recherche à proximité")).toBeVisible();
    await expect.element(row("Vos ordinateurs")).toBeVisible();
    await expect
      .element(page.getByText("Trouvez des ordinateurs sur votre réseau local."))
      .toBeVisible();
    await expect
      .element(page.getByText("Trouvez les ordinateurs connectés à votre compte."))
      .toBeVisible();
  });
});

const VPN_ROW = "Your own VPN (Tailscale and others)";

test("on the desktop app's own computer the VPN row opens the paired VPN controls", async () => {
  device.localDaemon = true;
  device.vpnBridge = true;
  cameras("videoinput");
  await mount(360, async () => {
    // The scan row arrives once the camera list is read and moves the rows below it.
    await expect.element(row("Scan QR code")).toBeVisible();
    await expect.element(row(VPN_ROW)).toBeVisible();
    await expect
      .element(page.getByText("Paired devices can reconnect over a VPN you set up."))
      .toBeVisible();
    expect(page.getByTestId("vpn-controls").query()).toBeNull();
    await act(async () => row(VPN_ROW).click());
    await expect.element(page.getByTestId("vpn-controls")).toBeVisible();
  });
});

test.each([
  { name: "another computer", localDaemon: false, vpnBridge: true },
  { name: "no desktop bridge", localDaemon: true, vpnBridge: false },
])("there is no VPN row for $name", async ({ localDaemon, vpnBridge }) => {
  Object.assign(device, { localDaemon, vpnBridge });
  await mount(360, async () => {
    await expect.element(row("Your computers")).toBeVisible();
    expect(row(VPN_ROW).query()).toBeNull();
  });
});
