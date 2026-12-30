import React, { act } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/contexts/toast-context";
import { AppearanceProvider } from "@/appearance/provider";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import { useHostFeature } from "@/runtime/host-features";
import SettingsScreen from "./settings-screen";

const bodyGate = vi.hoisted(() => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
});

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: dark } = await import("@/styles/theme");
  const theme = () => dark;
  const breakpoint = () => {
    const width = window.innerWidth;
    if (width >= 1200) return "xl";
    if (width >= 992) return "lg";
    if (width >= 600) return "md";
    return "xs";
  };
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
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: breakpoint(), insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    }),
    UnistylesRuntime: new Proxy(
      { themeName: "dark", insets: { top: 0, bottom: 0, left: 0, right: 0 } } as Record<
        string,
        unknown
      >,
      { get: (target, key) => (key in target ? target[key as string] : () => undefined) },
    ),
    StyleSheet: {
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      hairlineWidth: 1,
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: unknown, rt: unknown) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown, rt: unknown) => object } & Record<string, unknown>) {
        const rt = { breakpoint: breakpoint() };
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme(), rt),
          ...uniProps?.(theme(), rt),
        });
      },
  };
});

vi.mock("expo-router", () => {
  const router = { push: () => undefined, replace: () => undefined, back: () => undefined };
  return {
    useFocusEffect: () => undefined,
    useNavigation: () => ({
      addListener: () => () => undefined,
      setOptions: () => undefined,
      isFocused: () => true,
      goBack: () => undefined,
      navigate: () => undefined,
      dispatch: () => undefined,
      canGoBack: () => false,
      getState: () => undefined,
    }),
    useRootNavigationState: () => undefined,
    router,
    useRouter: () => router,
    usePathname: () => "/settings/general",
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    useSegments: () => [],
    Redirect: () => null,
    Link: ({ children }: { children?: React.ReactNode }) => children ?? null,
    Stack: Object.assign(() => null, { Screen: () => null }),
  };
});

vi.mock("expo-router/react-navigation", () => ({
  usePreventRemove: () => undefined,
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
  useNavigation: () => ({ setOptions: () => {}, addListener: () => () => {} }),
}));

// Spies, not a factory: a factory that loads the real module waits on itself through its import
// loop, and the file never starts.
vi.mock("@/runtime/host-features", { spy: true });
vi.mocked(useHostFeature).mockImplementation(() => false);

vi.mock("@/hosts/add-host", () => ({
  useAddHost: () => () => undefined,
  canScanQr: () => false,
  canSearchLocalNetwork: () => false,
}));

vi.mock("@/screens/settings/settings-body", async () => {
  await bodyGate.promise;
  return {
    default: () => <div data-testid="lazy-settings-body">body content</div>,
    SettingsDetailActions: () => null,
    SettingsAgentProfilesPage: () => null,
  };
});

const HOSTS = [
  {
    serverId: "studio-pc",
    label: "Studio PC",
    appearance: {},
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: "2026-11-10T00:00:00.000Z",
    updatedAt: "2026-11-10T00:00:00.000Z",
  },
] as unknown as HostProfile[];
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

afterEach(() => cleanup());

test("the Settings shell paints before the lazy body resolves and shows no gated row early", async () => {
  (
    getHostRuntimeStore() as unknown as { setHostsAndSync(hosts: HostProfile[]): void }
  ).setHostsAndSync(HOSTS);
  await page.viewport(1440, 900);
  await act(async () => {
    render(
      <div style={{ width: 1440, height: 900, display: "flex" }}>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AppearanceProvider colorScheme="dark">
              <SettingsScreen
                view={{ kind: "section", section: "general" }}
                onContentLayout={vi.fn()}
              />
            </AppearanceProvider>
          </ToastProvider>
        </QueryClientProvider>
      </div>,
    );
  });

  await waitFor(
    () => expect(document.querySelector('[data-testid="settings-sidebar"]')).not.toBeNull(),
    { timeout: 20_000 },
  );
  expect(document.querySelector('[data-testid="lazy-settings-body"]')).toBeNull();
  // A paid-plan/permission row must not be shown until its body checks have loaded.
  expect(document.querySelector('[data-testid="service-connections-paid-required"]')).toBeNull();

  bodyGate.release();
  await waitFor(
    () => expect(document.querySelector('[data-testid="lazy-settings-body"]')).not.toBeNull(),
    { timeout: 20_000 },
  );
  expect(document.querySelector('[data-testid="settings-sidebar"]')).not.toBeNull();
}, 30_000);
