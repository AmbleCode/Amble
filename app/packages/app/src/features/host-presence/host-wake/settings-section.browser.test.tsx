import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { page } from "vitest/browser";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { i18n } from "@/i18n/i18next";
import { HostOptionsCard } from "@/screens/settings/host-options-card";
import { HostPermissionOptionsCard } from "@/screens/settings/host-permission-options";
import {
  clearSettingsReveal,
  getSettingsReveal,
  requestSettingsReveal,
} from "@/screens/settings/settings-reveal";
import type { MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";

vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { router, useRouter: () => router };
});

// The section reads only `features.remoteAccess.wake`; the fixture config stays partial.
type FixtureConfig = {
  features?: { remoteAccess?: { wake?: { enabled: boolean; minimumRole: string } } };
} & Record<string, unknown>;

const fixture = vi.hoisted(() => ({
  supported: true,
  focused: true,
  connected: true,
  owner: true,
  enabledBuild: true,
  mode: "dark",
  scale: 1,
  loading: false,
  config: null as FixtureConfig | null,
  patch: vi.fn<(patch: MutableDaemonConfigPatch) => Promise<FixtureConfig | undefined>>(),
}));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => fixture.focused }));
vi.mock("./build-policy", () => ({ isHostWakeEnabled: () => fixture.enabledBuild }));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => null,
  useHostRuntimeSnapshot: () => ({ connectionStatus: fixture.connected ? "online" : "offline" }),
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHostFeature: (_id: string, name: string) =>
    name === "hostWakePolicy" ? fixture.supported : true,
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useIsLocalDaemon: () => false,
  useLocalDaemonServerId: () => null,
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
  primeLocalDaemonServerId: () => {},
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({
    config: fixture.config,
    isLoading: fixture.loading,
    patchConfig: fixture.patch,
  }),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: Object.fromEntries(
        ["host", "other"].map((id) => [
          id,
          {
            serverInfo: {
              permissions: fixture.owner ? ["daemon.manage"] : ["daemon.read"],
              features: {
                lockedHost: {
                  enabled: false,
                  desktopEnabled: false,
                  locked: false,
                  observedAt: null,
                },
                webAccess: { enabled: true },
              },
            },
          },
        ]),
      ),
    }),
}));
vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    StyleSheet: {
      ...NativeStyleSheet,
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
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

let root: Root | null = null;
let container: HTMLDivElement;
async function render(serverId = "host") {
  if (!root) {
    container = document.createElement("div");
    Object.assign(container.style, {
      width: "calc(100vw - 32px)",
      maxWidth: "760px",
      margin: "16px auto",
    });
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () =>
    root!.render(
      <I18nextProvider i18n={i18n}>
        <HostOptionsCard serverId={serverId} />
        <HostPermissionOptionsCard serverId={serverId} />
      </I18nextProvider>,
    ),
  );
}
async function click(selector: string) {
  await act(async () => container.querySelector<HTMLElement>(selector)!.click());
}
const wakeToggle = () => container.querySelector('[data-testid="host-wake-enabled"]')!;
beforeEach(() => {
  clearSettingsReveal();
  fixture.focused = true;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.supported = fixture.connected = fixture.owner = fixture.enabledBuild = true;
  fixture.loading = false;
  fixture.mode = "dark";
  fixture.scale = 1;
  fixture.config = {
    mcp: { injectIntoAgents: false },
    providers: {},
    browserTools: { enabled: false },
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    autoUpdateProviderClis: true,
    features: { remoteAccess: { wake: { enabled: false, minimumRole: "owner" } } },
  };
  fixture.patch.mockReset().mockImplementation(async (patch) => {
    fixture.config = {
      ...fixture.config!,
      features: {
        ...fixture.config?.features,
        remoteAccess: {
          ...fixture.config?.features?.remoteAccess,
          ...patch.features?.remoteAccess,
        },
      },
    };
    return fixture.config ?? undefined;
  });
});
afterEach(() => {
  clearSettingsReveal();
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
  document.body.style.backgroundColor = "";
});

test("a firmware search opens and focuses Wake setup for the selected computer", async () => {
  await render();
  await act(async () => {
    requestSettingsReveal({
      kind: "host-section",
      section: "host",
      serverId: "host",
      anchor: "host-wake-setup-toggle",
    });
  });
  await vi.waitFor(() => {
    const toggle = container.querySelector('[data-testid="host-wake-setup-toggle"]');
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(toggle);
    expect(getSettingsReveal()).toBeNull();
  });
  expect(container.textContent).toContain("firmware and network adapter settings");
  expect(fixture.patch).not.toHaveBeenCalled();
});

test.each(["other computer", "inactive screen"])(
  "Wake setup does not consume a search for %s",
  async (scenario) => {
    fixture.focused = scenario !== "inactive screen";
    const intent = requestSettingsReveal({
      kind: "host-section",
      section: "host",
      serverId: scenario === "other computer" ? "other" : "host",
      anchor: "host-wake-setup-toggle",
    });
    await render();
    expect(
      container
        .querySelector('[data-testid="host-wake-setup-toggle"]')
        ?.getAttribute("aria-expanded"),
    ).toBe("false");
    expect(getSettingsReveal()?.id).toBe(intent.id);
    expect(fixture.patch).not.toHaveBeenCalled();
  },
);

test("Permissions saves the wake switch and keeps setup on the network hint row", async () => {
  await render();
  const options = container.querySelector('[data-testid="host-options-settings"]')!;
  expect(container.textContent).toContain("Allow remote wake");
  expect(container.textContent).toContain("Must be on the same local network");
  expect(container.textContent).not.toContain("(Must be on the same local network)");
  const setupToggle = container.querySelector('[data-testid="host-wake-setup-toggle"]')!;
  expect(setupToggle.parentElement?.textContent).toContain("Must be on the same local network");
  expect(options.contains(wakeToggle())).toBe(true);
  expect(container.querySelector('[data-testid="host-wake-minimum-role"]')).toBeNull();
  expect(options.querySelector('[data-testid="web-access-settings"]')).not.toBeNull();
  expect(
    container.querySelector(
      '[data-testid="host-lifecycle-settings"] [data-testid="provider-updates-settings"]',
    ),
  ).not.toBeNull();
  expect(wakeToggle().getAttribute("aria-checked")).toBe("false");
  await click('[data-testid="host-wake-enabled"]');
  expect(fixture.patch).toHaveBeenLastCalledWith({
    features: { remoteAccess: { wake: { enabled: true, minimumRole: "owner" } } },
  });
  expect(wakeToggle().getAttribute("aria-checked")).toBe("true");
  await click('[data-testid="host-wake-enabled"]');
  expect(fixture.patch).toHaveBeenLastCalledWith({
    features: { remoteAccess: { wake: { enabled: false, minimumRole: "owner" } } },
  });
});

test("Wake setup is optional help and preserves the selected access level", async () => {
  fixture.config!.features!.remoteAccess!.wake = { enabled: true, minimumRole: "developer" };
  await render();
  const toggle = container.querySelector('[data-testid="host-wake-setup-toggle"]')!;
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(container.querySelector('[data-testid="host-wake-setup-details"]')).toBeNull();
  await click('[data-testid="host-wake-setup-toggle"]');
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(container.textContent).toContain("Settings → Overview");
  expect(container.textContent).toContain("firmware and network adapter settings");
  await click('[data-testid="host-wake-setup-toggle"]');
  expect(fixture.patch).not.toHaveBeenCalled();
  expect(fixture.config!.features!.remoteAccess!.wake).toEqual({
    enabled: true,
    minimumRole: "developer",
  });
  expect(wakeToggle().getAttribute("aria-checked")).toBe("true");
});

test.each(["developer", "offline", "loading"])("%s cannot save wake settings", async (state) => {
  if (state === "developer") fixture.owner = false;
  if (state === "offline") fixture.connected = false;
  if (state === "loading") {
    fixture.config = null;
    fixture.loading = true;
  }
  await render();
  expect(wakeToggle().getAttribute("aria-disabled")).toBe("true");
  await click('[data-testid="host-wake-enabled"]');
  expect(fixture.patch).not.toHaveBeenCalled();
});

test("absence retains old permissions without saving a wider rule on mount", async () => {
  fixture.config!.features = {};
  await render();
  expect(container.textContent).not.toContain("Existing per-device wake permissions still apply");
  expect(fixture.patch).not.toHaveBeenCalled();
  await click('[data-testid="host-wake-enabled"]');
  expect(fixture.patch).toHaveBeenLastCalledWith({
    features: { remoteAccess: { wake: { enabled: true, minimumRole: "owner" } } },
  });
});

test.each(["older-host", "disabled-build"])(
  "%s retains the other Permissions options without wake controls",
  async (state) => {
    if (state === "older-host") fixture.supported = false;
    else fixture.enabledBuild = false;
    await render();
    expect(container.querySelector('[data-testid="host-wake-settings"]')).toBeNull();
    expect(container.querySelector('[data-testid="web-access-settings"]')).not.toBeNull();
  },
);

test("failed or unacknowledged saves keep the previous value and explain recovery", async () => {
  fixture.patch.mockResolvedValue(undefined);
  await render();
  await click('[data-testid="host-wake-enabled"]');
  expect(wakeToggle().getAttribute("aria-checked")).toBe("false");
  expect(container.textContent).toContain("Could not save wake settings");
  expect(container.textContent).toContain("WAKE_SETTINGS_SAVE_FAILED");
});

test("pending saves block duplicates and a late failure cannot appear on another computer", async () => {
  let reject!: (error: Error) => void;
  fixture.patch.mockImplementation(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  await render();
  await click('[data-testid="host-wake-enabled"]');
  await click('[data-testid="host-wake-enabled"]');
  expect(fixture.patch).toHaveBeenCalledTimes(1);
  await render("other");
  await act(async () => reject(new Error("failure")));
  expect(container.textContent).not.toContain("Could not save wake settings");
});

test.each([
  [320, "dark", 1.4],
  [390, "light", 1],
  [1100, "dark", 1],
] as const)("Permissions options fit %spx in %s with text scale %s", async (width, mode, scale) => {
  await page.viewport(width, 1600);
  fixture.mode = mode;
  fixture.scale = scale;
  fixture.config!.features!.remoteAccess!.wake = { enabled: true, minimumRole: "developer" };
  document.body.style.backgroundColor = mode === "dark" ? "#101416" : "#f5f5f5";
  await render();
  const toggle = wakeToggle().getBoundingClientRect();
  expect(toggle.right).toBeLessThanOrEqual(width);
  for (const element of container.querySelectorAll<HTMLElement>(
    '[data-testid="host-wake-settings"] *',
  )) {
    const bounds = element.getBoundingClientRect();
    if (bounds.width > 0) expect(bounds.right).toBeLessThanOrEqual(width);
  }
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  await page.screenshot({
    path: `../../../../.vitest-screenshots/host-wake-role-options-${width}-${mode}.png`,
  });
});
