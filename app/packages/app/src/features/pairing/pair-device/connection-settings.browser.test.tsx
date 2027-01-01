import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { ConnectionSettingsPanel } from "./connection-settings";

void i18n;
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { switchGeometryForLayout } from "@/components/ui/control-geometry";

const fixture = vi.hoisted(() => ({
  mode: "dark",
  scale: 1,
  owner: { lanState: vi.fn(), saveLan: vi.fn(), lanPin: vi.fn(), saveOverlay: vi.fn() },
  preview: { lanState: vi.fn(), saveLan: vi.fn() },
  restart: vi.fn(),
  copy: vi.fn(),
}));
vi.mock("@/desktop/host", async () => ({
  ...(await vi.importActual<typeof import("@/desktop/host")>("@/desktop/host")),
  getDesktopHost: () => ({ remoteOwner: fixture.owner, clientPreview: fixture.preview }),
  isElectronRuntime: () => false,
}));
vi.mock("@/desktop/daemon/desktop-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  restartDesktopDaemon: fixture.restart,
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: fixture.copy }));
// Vitest does not apply the production Worklets Babel transform, so Reanimated
// cannot track `value` across the fixture's asynchronous host-state update.
// Remount the shipped switch on each value to inspect its actual settled layout.
// This is appearance/interaction evidence, not animation-continuity acceptance.
vi.mock("@/components/ui/switch", async () => {
  const { Switch } =
    await vi.importActual<typeof import("@/components/ui/switch")>("@/components/ui/switch");
  return {
    Switch: function SettledSwitch(props: React.ComponentProps<typeof Switch>) {
      return <Switch key={props.value ? "on" : "off"} {...props} />;
    },
  };
});
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-svg", async () => ({
  ...(await import("../../../../test-stubs/react-native-svg-elements")),
  ...(await import(
    // @ts-expect-error The web-only package entry has no declaration file.
    "react-native-svg/lib/module/elements.web.js"
  )),
}));
// Use the shipped controls, QR renderer and product palettes. Native theme
// updates and installed-device behavior remain separate acceptance gates.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: {
        ...theme.fontSize,
        base: theme.fontSize.base * fixture.scale,
        sm: theme.fontSize.sm * fixture.scale,
      },
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current() }),
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>, rt: { breakpoint?: string }) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>, rt: { breakpoint?: string }) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), {}),
          ...uniProps?.(current(), {}),
        });
      },
  };
});

function expectCentered(element: Element, parent: Element) {
  const rect = element.getBoundingClientRect();
  const bounds = parent.getBoundingClientRect();
  expect(Math.abs(rect.left - bounds.left - (bounds.right - rect.right))).toBeLessThanOrEqual(1);
}

const network = { interfaceName: "Ethernet", address: "192.168.1.3" };
const initial = {
  saved: { enabled: false },
  effective: null,
  active: false,
  locked: false,
  restartRequired: false,
  defaulted: false,
  choices: [network],
};

test.each([320, 1100])("combined local network settings fit at %ipx", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.mode = "dark";
  fixture.scale = 1;
  fixture.owner.lanState.mockResolvedValue(initial);
  fixture.preview.lanState.mockResolvedValue(initial);
  fixture.owner.saveLan.mockResolvedValue({ ...initial, restartRequired: true });
  fixture.preview.saveLan.mockResolvedValue({ ...initial, restartRequired: true });
  await page.viewport(width, 1000);
  const container = document.createElement("div");
  Object.assign(container.style, {
    width: `${width - 32}px`,
    margin: "16px auto",
    backgroundColor: "#141618",
    display: "flow-root",
  });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<ConnectionSettingsPanel />));
    // Host access is visible up front; app viewing waits behind the disclosure.
    await expect
      .element(page.getByRole("button", { name: "Advanced connection settings", exact: true }))
      .toHaveAttribute("aria-expanded", "false");
    expect(page.getByRole("button", { name: "Save LAN settings" }).elements()).toHaveLength(1);
    expect(
      page.getByRole("switch", { name: "Enable nearby full host access" }).elements(),
    ).toHaveLength(1);
    expect(page.getByRole("switch", { name: "Enable nearby app viewing" }).elements()).toHaveLength(
      0,
    );
    await page.screenshot({
      path: `../../../../.vitest-screenshots/connection-settings-collapsed-${width}.png`,
      element: container,
    });
    await page.getByRole("button", { name: "Advanced connection settings", exact: true }).click();
    expect(page.getByRole("button", { name: "Refresh LAN settings" }).elements()).toHaveLength(1);
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/combined-lan-${width}.png`,
      element: container,
    });
    await page.getByRole("switch", { name: "Enable nearby full host access" }).click();
    await page.getByRole("switch", { name: "Enable nearby app viewing" }).click();
    expect(page.getByRole("radio").elements()).toHaveLength(1);
    for (const radio of page.getByRole("radio", { name: /Ethernet/ }).elements()) {
      await act(async () => (radio as HTMLElement).click());
    }
    await expect
      .element(page.getByRole("textbox", { name: "LAN preview port" }))
      .toHaveValue("6791");
    await expect
      .element(page.getByRole("textbox", { name: "Full Access LAN port" }))
      .toHaveValue("6792");
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/combined-lan-enabled-${width}.png`,
      element: container,
    });
    await page.getByRole("button", { name: "Hide advanced connection settings" }).click();
    expect(page.getByRole("textbox", { name: "Full Access LAN port" }).elements()).toHaveLength(0);
    expect(fixture.owner.saveLan).not.toHaveBeenCalled();
    expect(fixture.preview.saveLan).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Advanced connection settings", exact: true }).click();
    await expect.element(page.getByRole("radio", { name: /Ethernet/ }).first()).toBeChecked();
    await page.getByRole("button", { name: "Save LAN settings" }).click();
    await expect.element(page.getByRole("button", { name: "Restart host" })).toBeVisible();
    expect(fixture.preview.saveLan).toHaveBeenCalledWith({ enabled: true, ...network, port: 6791 });
    expect(fixture.owner.saveLan).toHaveBeenCalledWith({ enabled: true, ...network, port: 6792 });
    expect(fixture.restart).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([
  { width: 320, mode: "dark", scale: 1 },
  { width: 390, mode: "dark", scale: 1 },
  { width: 1100, mode: "dark", scale: 1 },
  { width: 320, mode: "light", scale: 1 },
  { width: 1100, mode: "light", scale: 1 },
  { width: 320, mode: "dark", scale: 1.4 },
])(
  "host verification stays centered at $width px in $mode at $scale text scale",
  async ({ width, mode, scale }) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    fixture.mode = mode;
    fixture.scale = scale;
    fixture.owner.lanState.mockResolvedValue({
      ...initial,
      saved: { enabled: true, ...network, port: 6792 },
      effective: { ...network, port: 6792 },
      active: true,
      choices: [
        network,
        { interfaceName: "vEthernet (WSL (Hyper-V firewall))", address: "172.24.160.1" },
      ],
      overlay: {
        interfaceName: "Tailscale",
        address: "100.101.102.103",
        enabled: false,
        active: false,
      },
    });
    fixture.preview.lanState.mockResolvedValue(initial);
    fixture.owner.lanPin.mockResolvedValue({
      kind: "amble-owner-lan-v1",
      serverId: "fixture-host",
      daemonPublicKeyB64: "A".repeat(43) + "=",
      endpoint: { address: network.address, port: 6792 },
    });
    await page.viewport(width, scale > 1 ? 1600 : 1000);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width - 32}px`,
      margin: "16px auto",
      backgroundColor: mode === "dark" ? "#141618" : "#ffffff",
      display: "flow-root",
    });
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<ConnectionSettingsPanel />));
      const panel = container.querySelector<HTMLElement>(
        '[data-testid="host-verification-panel"]',
      )!;
      const trigger = page.getByRole("button", { name: "Show host verification QR" });
      const card = container.querySelector<HTMLElement>('[data-testid="owner-lan-access"]')!;
      await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
      expect(panel.textContent).not.toContain("The regular pairing QR already includes");
      expect(trigger.element().getBoundingClientRect().width).toBeLessThan(
        panel.getBoundingClientRect().width,
      );
      expect(trigger.element().getBoundingClientRect().right).toBeLessThanOrEqual(
        card.getBoundingClientRect().right,
      );
      expect(card.contains(page.getByRole("button", { name: "Save LAN settings" }).element())).toBe(
        false,
      );
      const overlay = container.querySelector<HTMLElement>(
        '[data-testid="owner-overlay-network"]',
      )!;
      const title = page.getByText("Nearby host access", { exact: true }).element();
      expect(
        Math.abs(
          overlay.firstElementChild!.getBoundingClientRect().left -
            title.getBoundingClientRect().left,
        ),
      ).toBeLessThanOrEqual(1);
      await expect
        .element(page.getByRole("switch", { name: "Enable overlay reconnect" }))
        .not.toBeChecked();
      const hostSwitch = page.getByRole("switch", { name: "Enable nearby full host access" });
      await expect.element(hostSwitch).toBeChecked();
      // Confirm the fixture captures the shipped switch's settled on-state.
      const thumb = hostSwitch.element().firstElementChild!.firstElementChild!;
      await expect
        .poll(() => getComputedStyle(thumb).transform)
        .toBe(`matrix(1, 0, 0, 1, ${switchGeometryForLayout("md", width < 768).thumbTravel}, 0)`);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/host-verification-collapsed-${mode}-${width}-${scale}.png`,
        element: container,
      });
      await trigger.click();
      await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
      expect(panel.textContent).toContain("For manual address entry");
      const qr = page.getByLabelText("Host verification QR code");
      await expect.element(qr).toBeVisible();
      expectCentered(qr.element(), card);
      const copy = page.getByRole("button", { name: "Copy host verification link" });
      expectCentered(copy.element(), card);
      await page.getByRole("button", { name: "Advanced connection settings", exact: true }).click();
      for (const radio of page.getByRole("radio").elements()) {
        expect(radio.scrollWidth).toBeLessThanOrEqual(radio.clientWidth + 1);
        expect(radio.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      }
      const networkGroup = page.getByRole("radiogroup", { name: "Host access network" }).element();
      await act(async () => {
        networkGroup.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
      });
      const lastRadio = networkGroup.querySelectorAll<HTMLElement>('[role="radio"]')[1];
      expect(lastRadio.getAttribute("aria-checked")).toBe("true");
      expect(document.activeElement).toBe(lastRadio);
      await copy.click();
      expect(fixture.copy).toHaveBeenCalledWith(expect.stringContaining("amble://owner-lan#pin="));
      await page.screenshot({
        path: `../../../../.vitest-screenshots/host-verification-expanded-${mode}-${width}-${scale}.png`,
        element: container,
      });
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      expect(fixture.owner.saveLan).not.toHaveBeenCalled();
      fixture.owner.lanPin.mockRejectedValue(new Error("fixture unavailable"));
      await trigger.click();
      await expect
        .element(page.getByText("Host verification unavailable. OWNER_LAN_UNAVAILABLE"))
        .toBeVisible();
      expect(
        page.getByRole("button", { name: "Copy host verification link" }).elements(),
      ).toHaveLength(0);
      expect(trigger.element().getBoundingClientRect().right).toBeLessThanOrEqual(
        card.getBoundingClientRect().right,
      );
      await page.screenshot({
        path: `../../../../.vitest-screenshots/host-verification-error-${mode}-${width}-${scale}.png`,
        element: container,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([
  { width: 320, mode: "dark" },
  { width: 1100, mode: "light" },
])(
  "stale address recovery and returning network status at $width in $mode",
  async ({ width, mode }) => {
    vi.clearAllMocks();
    fixture.mode = mode;
    fixture.scale = width === 320 ? 1.2 : 1;
    const current = {
      interfaceName: "vEthernet (JARVIS-LAN) with a long computer network name",
      address: "192.168.1.95",
    };
    const saved = { enabled: true, interfaceName: "Wi-Fi 3", address: "192.168.1.178", port: 6792 };
    fixture.owner.lanState.mockResolvedValue({
      ...initial,
      saved,
      choices: [current],
      code: "OWNER_LAN_UNAVAILABLE",
    });
    fixture.preview.lanState.mockResolvedValue(initial);
    await page.viewport(width, 1200);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width - 32}px`,
      margin: "16px auto",
      backgroundColor: mode === "dark" ? "#141618" : "#ffffff",
    });
    document.body.append(container);
    const root = createRoot(container);
    const panel = (visible: boolean) => (
      <PanelVisibilityProvider visible={visible}>
        <ConnectionSettingsPanel />
      </PanelVisibilityProvider>
    );
    try {
      await act(async () => root.render(panel(true)));
      await expect
        .element(
          page.getByText(
            "Saved Wi-Fi 3 address 192.168.1.178 is unavailable. Choose a current network address.",
          ),
        )
        .toBeVisible();
      await page.getByRole("button", { name: "Choose network address", exact: true }).click();
      const radio = page.getByRole("radio", { name: /JARVIS-LAN/ });
      await expect.element(radio).not.toBeChecked();
      await radio.click();
      await page.getByLabelText("Full Access LAN port").fill("7801");
      await act(async () => root.render(panel(false)));
      fixture.owner.lanState.mockResolvedValue({
        ...initial,
        saved,
        choices: [current],
        code: "OWNER_LAN_UNAVAILABLE",
        overlay: {
          interfaceName: "Tailscale",
          address: "100.64.10.35",
          enabled: false,
          active: false,
        },
      });
      await act(async () => root.render(panel(true)));
      await expect
        .element(page.getByText("Overlay network detected: Tailscale \u00b7 100.64.10.35"))
        .toBeVisible();
      await expect.element(page.getByText("Overlay reconnect is off.")).toBeVisible();
      await expect.element(page.getByLabelText("Full Access LAN port")).toHaveValue("7801");
      await expect.element(radio).toBeChecked();
      expect(fixture.owner.saveLan).not.toHaveBeenCalled();
      expect(fixture.owner.saveOverlay).not.toHaveBeenCalled();
      expect(fixture.restart).not.toHaveBeenCalled();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/network-status-recovery-${mode}-${width}.png`,
        element: container,
      });
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
