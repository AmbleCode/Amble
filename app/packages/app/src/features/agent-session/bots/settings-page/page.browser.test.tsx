/* eslint-disable react-perf/jsx-no-new-object-as-prop, react/jsx-no-constructed-context-values -- A test frame is measured once per render. */
import React, { act } from "react";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { BotAccessRequest, BotAccessSnapshot } from "@getpaseo/protocol/bot-connections";
import { i18n } from "@/i18n/i18next";
import { darkTheme } from "@/styles/theme";
import { dotsRepository } from "../device-store";
import { emptyDotsData } from "../model";
import { Text } from "react-native";
import { chordsContributionRegistry } from "../extensions/bridge";
import { BotsSettingsPage } from "./page";

// The shared native-only stand-in draws no sheet; a phone width needs the web one.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  // Phone widths report a phone breakpoint, so sheets and rows take their compact layout.
  const breakpoint = () => (window.innerWidth < 576 ? "xs" : "lg");
  const responsive = (value: unknown): unknown => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if ("xs" in record && "md" in record) return record[breakpoint() === "xs" ? "xs" : "md"];
    return Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [key, responsive(entry)]),
    );
  };
  return {
    useUnistyles: () => ({ theme, rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              responsive(typeof styles === "function" ? styles(theme)[key] : styles[key]),
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme),
          ...uniProps?.(theme),
        });
      },
  };
});

const fixture = vi.hoisted(() => ({
  supported: true,
  link: {} as { bot?: string },
  requests: [] as unknown[],
  access: null as unknown,
  push: vi.fn(),
  // Set where the computer offers Proactive Bots; the page reaches it through this client.
  client: null as unknown,
  // The computer whose local owner this desktop app is, where it is one.
  localServer: null as string | null,
}));
vi.mock("@/hooks/use-is-local-daemon", async (original) => ({
  ...(await original<object>()),
  useIsLocalDaemon: (serverId: string) => serverId === fixture.localServer,
}));
vi.mock("expo-router", () => ({
  router: { push: fixture.push },
  useLocalSearchParams: () => fixture.link,
  useRouter: () => ({ push: fixture.push }),
  usePathname: () => "/settings/bots",
  useNavigation: () => null,
  useFocusEffect: () => undefined,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  useHosts: () => [{ serverId: "host", label: "Studio PC", connections: [] }],
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeSnapshot: () => null,
  useHostRegistryLoaded: () => true,
  useHostMutations: () => ({}),
  useHostRuntimeConnectionStatus: () => "online",
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  getHostRuntimeStore: () => ({
    getClient: () => null,
    getSnapshot: () => null,
    subscribe: () => () => undefined,
    subscribeAll: () => () => undefined,
  }),
  isHostRuntimeConnected: () => false,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  // Keep later helpers (such as hostSupportsFeature) real; this page's hosts support everything.
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  hostSupportsFeature: () => true,
  useHostFeatureMap: () => new Map([["host", true]]),
  useHostFeature: () => true,
  useHostFeatureAvailabilityMap: () => new Map(),
  selectHostFeature: () => true,
}));
vi.mock("@/stores/session-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/stores/session-store")>();
  const state = () => ({
    sessions: {
      host: {
        serverInfo: {
          permissions: ["daemon.manage"],
          features: {
            botAccess: fixture.supported,
            botIsolation: true,
            botProactivity: fixture.client !== null,
          },
        },
        // Read by the app's attachment cleanup, which starts with the draft store.
        agentStreamTail: new Map(),
        agentStreamHead: new Map(),
      },
    },
  });
  const useSessionStore = Object.assign((select: (value: unknown) => unknown) => select(state()), {
    getState: state,
    subscribe: () => () => undefined,
    subscribeAll: () => () => undefined,
  });
  return { ...actual, useSessionStore, selectAgentTurnPresentation: () => null };
});
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { chordsBotsOnOwnComputer: true },
    patchConfig: async () => undefined,
  }),
}));
vi.mock("../pets/look-store", async (original) => ({
  ...(await original<object>()),
  HostBotLookProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../host-capabilities", async (original) => ({
  ...(await original<object>()),
  supportsBotsOwnerApprovals: () => false,
  requestBotsRuntime: async () => ({
    paused: false,
    revision: 3,
    updatedAt: 1793000000000,
    durability: "confirmed",
    cleanup: [],
  }),
  requestBotAccess: async (_serverId: string, request: BotAccessRequest) => {
    fixture.requests.push(request);
    const access = fixture.access as BotAccessSnapshot;
    if (request.action === "access_set_host")
      fixture.access = {
        ...access,
        revision: "b".repeat(64),
        host: { mode: request.mode },
      };
    return { type: "bot-access", access: fixture.access };
  },
}));

const OUT = "../../../../../../../../output/bots-settings-20261129";
let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  fixture.supported = true;
  fixture.link = {};
  fixture.requests = [];
  fixture.client = null;
  fixture.localServer = null;
  fixture.push.mockReset();
  fixture.access = {
    revision: "a".repeat(64),
    host: { mode: "allowed" },
    connections: [
      { name: "calendar", transport: "http", supported: true, allowed: true },
      {
        name: "company-mail-with-a-long-connection-name",
        transport: "http",
        supported: true,
        allowed: false,
      },
    ],
    bots: [
      {
        dotId: "researcher",
        mode: "ask",
        connections: [{ name: "calendar", enabled: true }],
      },
    ],
  } satisfies BotAccessSnapshot;
  await dotsRepository.load();
  dotsRepository.change(() => ({
    ...emptyDotsData(),
    dots: [
      { id: "researcher", name: "Researcher", instructions: "", spaceId: null },
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
    ],
  }));
  container = document.createElement("div");
  container.style.cssText = `max-width:720px;margin:auto;padding:16px;background:${darkTheme.colors.surface0};min-height:700px`;
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.surface0;
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
const insets = { top: 0, left: 0, right: 0, bottom: 0 };
const fill = { flex: 1 };
/** The page inside what the app wraps around a sheet. */
// The device's own settings on this page are read through React Query.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
async function show() {
  const frame = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  await act(async () =>
    root.render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <SafeAreaFrameContext.Provider value={frame}>
          <GestureHandlerRootView style={fill}>
            <BottomSheetModalProvider>
              <ReducedMotionConfig mode={ReduceMotion.Always} />
              <QueryClientProvider client={queryClient}>
                <BotsSettingsPage serverId="host" />
              </QueryClientProvider>
            </BottomSheetModalProvider>
          </GestureHandlerRootView>
        </SafeAreaFrameContext.Provider>
      </SafeAreaInsetsContext.Provider>,
    ),
  );
}
/**
 * Pictures one screen at a time, at a height the browser draws unscaled, once sheets have finished
 * opening. Restores the viewport the assertions use.
 */
async function capture(width: number, height: number, name: string) {
  await page.viewport(width, 720);
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 700)));
  const scroller = document.scrollingElement!;
  for (let screen = 1, top = 0; screen <= 4; screen += 1, top += 660) {
    scroller.scrollTop = top;
    await page.screenshot({ path: `${OUT}/${name}-${width}-${screen}.png` });
    if (top + 720 >= scroller.scrollHeight) break;
  }
  scroller.scrollTop = 0;
  await page.viewport(width, height);
}

test.each([
  [390, 2200],
  [1100, 1800],
])("the Bots page and one Bot's overrides at %ipx", async (width, height) => {
  await page.viewport(width, height);
  await show();
  await expect.element(page.getByText("For Bot chats on Studio PC")).toBeVisible();
  await expect.element(page.getByTestId("bots-connection-calendar")).toBeVisible();
  await expect
    .element(page.getByTestId("bots-settings-scope-note"))
    .toHaveTextContent("A chat's own agent tools follow its permission mode.");
  await expect.element(page.getByText("Connections: Ask every time. Turned on: 1")).toBeVisible();
  await expect.element(page.getByText("Run Bots on their own computer")).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await capture(width, height, "page");

  await page.getByTestId("bots-host-mode").click();
  await page.getByTestId("bots-host-mode-ask").click();
  await expect
    .element(page.getByText("Every use needs approval, even ones you allowed."))
    .toBeVisible();
  expect(fixture.requests.at(-1)).toEqual({
    action: "access_set_host",
    mode: "ask",
    expectedRevision: "a".repeat(64),
  });

  await page.getByTestId("bots-row-researcher").click();
  await expect.element(page.getByTestId("bot-sheet-connections")).toBeVisible();
  await expect.element(page.getByTestId("bot-connection-calendar-switch")).toBeVisible();
  await expect.element(page.getByText("Never, for every Bot").last()).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  await capture(width, height, "bot");
  // The longest names stay inside the sheet, and all three choices can be picked.
  await act(async () => void (await i18n.changeLanguage("ru")));
  const trigger = page.getByTestId("bot-mode").element().getBoundingClientRect();
  const sheet = page.getByTestId("bot-sheet-connections").element().getBoundingClientRect();
  expect(trigger.right).toBeLessThanOrEqual(sheet.right);
  expect(trigger.left).toBeGreaterThanOrEqual(sheet.left);
  await page.getByTestId("bot-mode").click();
  for (const mode of ["ask", "allowed", "off"])
    await expect.element(page.getByTestId(`bot-mode-${mode}`)).toBeVisible();
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 700)));
  await page.screenshot({ path: `${OUT}/mode-menu-${width}.png` });
});

test("Proactive Bots settings are on the page where the computer offers them", async () => {
  const botProactivity = vi.fn(async () => ({
    enabled: true,
    wantsToHear: [],
    doNotWantToHear: [],
    style: "",
    lookTimes: [],
    lookEvery: null,
    allowedWithoutAsking: [],
  }));
  fixture.client = { botProactivity };
  await show();
  await expect.element(page.getByTestId("bots-hermes-proactivity")).toBeVisible();
  await expect.poll(() => botProactivity.mock.calls.length).toBeGreaterThan(0);
});

test("the local owner finds the switch for Bots controlling Amble, off until turned on", async () => {
  const computerUse = vi.fn(async () => ({
    enabled: true,
    appAllowlist: [],
    ambleControl: { enabled: true, mode: "ask", bots: false },
  }));
  vi.stubGlobal("ambleDesktop", { remoteOwner: { computerUse } });
  fixture.localServer = "host";
  await show();
  await expect.element(page.getByTestId("bots-amble-control-toggle")).toBeVisible();
  await expect.element(page.getByTestId("bots-amble-control-toggle")).not.toBeChecked();
  // Each control on the page reads the setting; reading writes nothing.
  expect((computerUse.mock.calls as unknown[][]).filter(([input]) => input !== undefined)).toEqual(
    [],
  );
});

test("Bot take-over and the per-Bot computer use switches are on the Bots page", async () => {
  await page.viewport(1100, 1800);
  const computerUse = vi.fn(async (input?: object) =>
    input
      ? { supported: true, bots: [{ agentId: "bot-1", name: "Researcher", enabled: false }] }
      : { enabled: true, appAllowlist: [], supported: true },
  );
  vi.stubGlobal("ambleDesktop", { platform: "win32", remoteOwner: { computerUse } });
  fixture.localServer = "host";
  const botLiveBrowser = vi.fn(async () => ({ takeoverAllowed: true }));
  fixture.client = { botLiveBrowser, botProactivity: () => new Promise(() => undefined) };
  await show();
  await expect.element(page.getByTestId("bot-takeover-setting-switch")).toBeChecked();
  await expect.element(page.getByTestId("computer-use-bot-bot-1")).not.toBeChecked();
  await expect.element(page.getByText(/follow Computer use in Permissions/)).toBeVisible();
  // Opening the page writes nothing.
  expect(botLiveBrowser.mock.calls).toEqual([[{ action: "takeover_access", botId: "computer" }]]);
  expect(computerUse.mock.calls).not.toContainEqual([
    expect.objectContaining({ agentId: "bot-1" }),
  ]);
  await capture(1100, 1800, "moved");
});

test("a device that is not the local owner is not offered that switch", async () => {
  const computerUse = vi.fn();
  vi.stubGlobal("ambleDesktop", { remoteOwner: { computerUse } });
  await show();
  await expect.element(page.getByTestId("bots-settings-list")).toBeVisible();
  expect(document.querySelector('[data-testid="bots-amble-control-toggle"]')).toBeNull();
  expect(computerUse).not.toHaveBeenCalled();
});

test("Backup & restore is reached from Settings, under Advanced", async () => {
  await show();
  await expect.element(page.getByTestId("bots-settings-advanced")).toBeInTheDocument();
  await expect.element(page.getByTestId("chords-settings-backup")).toBeInTheDocument();
});

test("a Bot with no chats has its tools and skills in Settings", async () => {
  fixture.link = { bot: "researcher" };
  await show();
  await expect.element(page.getByTestId("bot-sheet-review-tools")).toBeInTheDocument();
  await expect.element(page.getByTestId("bot-sheet-skills")).toBeInTheDocument();
});

test("a connection this Bot has not set up opens the tool review that sets it up", async () => {
  await page.viewport(390, 1600);
  fixture.link = { bot: "writer" };
  await show();
  const row = page.getByTestId("bot-connection-calendar");
  await expect.element(row).toBeVisible();
  await expect.element(page.getByTestId("bot-connection-calendar-switch")).not.toBeInTheDocument();
  const conversation = page.getByText("Choose a conversation");
  expect(conversation.elements()).toHaveLength(0);
  await row.click();
  await expect.element(conversation.first()).toBeVisible();
});

test("an older computer says to update and is sent nothing", async () => {
  await page.viewport(390, 1600);
  fixture.supported = false;
  await show();
  await expect
    .element(page.getByText("Update Amble on this computer to set Bot connections here"))
    .toBeVisible();
  await expect.element(page.getByTestId("bots-host-mode")).not.toBeInTheDocument();
  expect(fixture.requests).toEqual([]);
  await page.screenshot({ path: `${OUT}/older-computer-390.png` });
});

test("an add-on's settings section is drawn for the computer it is installed on", async () => {
  const section = (text: string) => ({
    kind: "settings-section" as const,
    id: "settings",
    label: "Settings",
    Component: () => <Text>{text}</Text>,
  });
  const removeHere = chordsContributionRegistry.register(
    { serverId: "host", pluginId: "test" },
    section("Add-on on this computer"),
  );
  const removeThere = chordsContributionRegistry.register(
    { serverId: "other", pluginId: "test" },
    section("Add-on somewhere else"),
  );
  try {
    await show();
    await expect.element(page.getByText("Add-on on this computer")).toBeInTheDocument();
    expect(page.getByText("Add-on somewhere else").query()).toBeNull();
  } finally {
    act(() => {
      removeHere();
      removeThere();
    });
  }
});

test("a link that names a Bot opens its overrides", async () => {
  await page.viewport(1100, 900);
  fixture.link = { bot: "researcher" };
  await show();
  await expect.element(page.getByTestId("bot-settings-sheet")).toBeVisible();
});
