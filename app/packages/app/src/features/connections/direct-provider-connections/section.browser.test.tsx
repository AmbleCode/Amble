// Browser evidence for Settings > AI & agents > Connections: the Accounts and keys list is the only
// view, from the first frame while the computer answers, and the onboarding key form stays masked.
import React, { act, createElement } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
// The native asset registry is unavailable in Vite; shipped SVG marks remain real.
vi.mock("expo-asset", () => ({ Asset: { fromModule: (uri: string) => ({ uri }) } }));
// Replace only the native SVG hosts, so the shipped provider paths are drawn and photographed.
vi.mock("react-native-svg", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const element =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) =>
      createElement(tag, props, children);
  return { ...actual, default: element("svg"), Svg: element("svg"), Path: element("path") };
});
// The shared native-only alias renders no modal; exercise the installed web sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));

const host = vi.hoisted(() => ({
  theme: "dark" as "dark" | "light",
  requests: [] as Array<Record<string, unknown>>,
  dialogs: [] as Array<{ title: string; message: string }>,
  answers: [] as boolean[],
  client: null as unknown,
  pool: true,
}));

vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const theme = () => (host.theme === "dark" ? darkTheme : lightTheme);
  const lazy = (styles: unknown) =>
    new Proxy(
      {},
      {
        get: (_target, key) => (styles as (theme: unknown) => object)(theme())[key as never],
        has: (_target, key) => key in (styles as (theme: unknown) => object)(theme()),
        ownKeys: () => Reflect.ownKeys((styles as (theme: unknown) => object)(theme())),
        getOwnPropertyDescriptor: (_target, key) => ({
          ...Object.getOwnPropertyDescriptor((styles as (theme: unknown) => object)(theme()), key),
          configurable: true,
        }),
      },
    );
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: host.theme, setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: unknown) => object;
      } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("@/constants/layout", async () => {
  const { useWindowDimensions } = await import("react-native");
  const actual = await vi.importActual<Record<string, unknown>>("@/constants/layout");
  return {
    ...actual,
    isCompactBreakpoint: (breakpoint?: string) => breakpoint === "xs" || breakpoint === "sm",
    useIsCompactFormFactor: () => useWindowDimensions().width < 720,
  };
});
vi.mock("react-i18next", async () => {
  const { credentialPoolResources } = await import("@/i18n/resources/credential-pool");
  const t = (key: string, options?: Record<string, string | number>) => {
    const value = key
      .replace(/^credentialPool\./, "")
      .split(".")
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        credentialPoolResources.en,
      );
    if (typeof value !== "string") return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options?.[name] ?? ""));
  };
  return { useTranslation: () => ({ t }), initReactI18next: { type: "3rdParty", init() {} } };
});
// Spy mode loads the module graph before applying the in-place substitute above.
vi.mock("@/components/adaptive-modal-sheet", { spy: true });
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeatureAvailabilityMap: (serverIds: readonly string[]) =>
    new Map(serverIds.map((serverId) => [serverId, true])),
  useHostFeatureMap: () => new Map(),
  useHostFeature: (_: string, feature: string) => feature !== "credentialPool" || host.pool,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => host.client,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/stores/session-store", () => ({
  getSessionAgentBase: () => null,
  selectAgentTimelineState: () => null,
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: { host: { serverInfo: { permissions: ["daemon.manage"], features: {} } } },
    }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({ entries: [] }),
  useProvidersSnapshot: () => ({
    entries: [{ provider: "copilot", label: "GitHub Copilot", status: "ready", models: [] }],
    refresh: async () => {},
  }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({}),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ patchConfig: async () => {} }),
}));
vi.mock("@/features/models/local-models", () => ({ LocalModelsSheet: () => null }));
vi.mock("@/features/providers/provider-setup", () => ({ ProviderSetupSheet: () => null }));

import { DirectProviderConnections, ProviderKeySetupSheet } from "./section";

// The real compact sheet is animated by native drivers the browser run does not advance, so its
// body can stay below the visible area and its backdrop takes the click. Draw the sheet's header
// and body in place: this test is about the masked field and the 390px fit of the form itself.
vi.mocked(AdaptiveModalSheet).mockImplementation(
  ({
    header,
    children,
  }: React.PropsWithChildren<{ header?: { title: string; subtitle?: React.ReactNode } }>) => (
    <div>
      {header ? <div>{header.title}</div> : null}
      {header?.subtitle}
      {children}
    </div>
  ),
);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listed = {
  requestId: "r",
  adoptExternalLogins: false,
  describesConnections: true,
  strategies: {},
  entries: [
    {
      id: "a",
      provider: "anthropic",
      label: "Work account",
      authType: "oauth",
      source: "device_code",
      priority: 0,
      status: "ok",
      requestCount: 3,
      borrowed: false,
    },
  ],
};

test.each([390, 960])(
  "shows only the new list while the computer answers at %ipx",
  async (width) => {
    for (const pool of [true, false]) {
      host.theme = "dark";
      host.pool = pool;
      let answer!: (value: unknown) => void;
      const pending = new Promise((resolve) => (answer = resolve));
      host.client = {
        providerPool: () => pending,
        providerKeys: async () => ({ entries: [], sources: ["claude", "codex", "opencode-go"] }),
      };
      await page.viewport(width, 900);
      document.body.style.margin = "0";
      document.body.style.background = "#181B1A";
      const container = document.createElement("div");
      container.style.cssText = `width:${width}px;box-sizing:border-box;padding:16px`;
      document.body.append(container);
      const root = createRegistriesRoot(container);
      try {
        await act(async () => root.render(<DirectProviderConnections serverId="host" />));
        expect(container.textContent).toContain("Accounts and keys");
        expect(container.textContent).not.toContain("Providers & keys");
        const first = pool ? "Loading accounts and keys" : "Update Amble on that computer";
        await expect.element(page.getByText(new RegExp(first))).toBeVisible();
        const name = pool ? "1-initial-load" : "3-older-computer";
        await page.screenshot({
          path: `../../../.vitest-screenshots/connections-${name}-${width}.png`,
        });
        if (pool) {
          await act(async () => answer(listed));
          await expect.element(page.getByText("Work account")).toBeVisible();
          expect(container.textContent).not.toContain("Providers & keys");
          await page.screenshot({
            path: `../../../.vitest-screenshots/connections-2-loaded-${width}.png`,
          });
        }
        expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
      } finally {
        await act(async () => root.unmount());
        container.remove();
      }
    }
  },
);

test.each([390, 960])(
  "onboarding key form stays masked and fits %ipx in both themes",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 800);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const onClose = vi.fn();
    const onKeyReady = vi.fn(async () => {});
    try {
      host.client = {
        providerKeys: async (input: { operation?: string; provider?: string; name?: string }) => ({
          sources: ["claude", "codex"],
          entries: [
            {
              id: "direct-key-work",
              provider: input.operation === "save" ? input.provider : "codex",
              name: input.name ?? "Work key",
              enabled: true,
            },
          ],
        }),
      };
      for (const theme of ["dark", "light"] as const) {
        host.theme = theme;
        await act(async () =>
          root.render(
            <GestureHandlerRootView key={theme}>
              <BottomSheetModalProvider>
                <ProviderKeySetupSheet
                  serverId="host"
                  initialProvider="codex"
                  onKeyReady={onKeyReady}
                  onClose={onClose}
                />
              </BottomSheetModalProvider>
            </GestureHandlerRootView>,
          ),
        );
        await expect
          .element(page.getByRole("button", { name: "Save and check key" }))
          .toBeVisible();
        await page.getByPlaceholder("For example, Work").fill("Work key");
        const key = page.getByPlaceholder("Paste a key");
        await key.fill("test-key");
        expect(key.element().getAttribute("type")).toBe("password");
        expect(document.body.scrollWidth).toBeLessThanOrEqual(width);
        const save = page.getByRole("button", { name: "Save and check key" }).element();
        expect(save.getBoundingClientRect().right).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../.vitest-screenshots/onboarding-api-key-${theme}-${width}.png`,
        });
        await act(async () => page.getByRole("button", { name: "Save and check key" }).click());
        await expect.poll(() => onKeyReady.mock.calls.length).toBeGreaterThan(0);
        expect(document.body.textContent).not.toContain("Open browser sign-in on host");
        onKeyReady.mockClear();
      }
    } finally {
      act(() => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
