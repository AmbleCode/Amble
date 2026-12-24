// Projects in the new Bots layout: the project board with its Bots, and the Tasks overview that
// shows what each assigned Bot is doing, through Amble's own project board over the device Bots
// store. Opening a Bot, its settings, its routines or its Space goes to the place that shows it.
import React, { act, useSyncExternalStore } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type DotsData } from "../model";
import { ProjectsPlace } from "./projects-place";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const store = vi.hoisted(() => ({
  data: null as unknown,
  snapshot: null as unknown,
  listeners: new Set<() => void>(),
}));

vi.mock("react-native-svg", async () => {
  const react = await import("react");
  // Every name the settings tree imports must exist, drawn or not.
  const names = [
    ..."Svg SvgXml Path Circle G Line Rect Polyline Polygon Ellipse".split(" "),
    ..."Defs LinearGradient Stop ClipPath".split(" "),
  ];
  const components = Object.fromEntries(
    names.map((name) => [
      name,
      ({ children, ...props }: React.SVGProps<SVGSVGElement>) =>
        react.createElement(name.toLowerCase(), props, children),
    ]),
  );
  // The shared stand-in supplies the elements these hand-made ones leave out (SvgUri and others).
  const stub = await vi.importActual<Record<string, unknown>>("react-native-svg");
  return { ...stub, ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const palettes = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  const breakpoint = () => (window.innerWidth < 576 ? "xs" : "lg");
  return {
    useUnistyles: () => ({ theme: theme(), rt: { breakpoint: breakpoint() } }),
    UnistylesRuntime: {
      themeName: appearance.mode,
      setTheme: () => undefined,
      getTheme: () => theme(),
    },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((value: unknown) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(theme())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (value: unknown) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: unknown) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, unknown> = {}) =>
      String(values.defaultValue ?? key).replace(/\{\{(\w+)\}\}/gu, (_match, name: string) =>
        String(values[name] ?? ""),
      ),
  }),
}));

// The run controls under the chats list have their own suites.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({
    getClient: () => null,
    getSnapshot: () => ({}),
  }),
  isHostRuntimeConnected: () => false,
  isHostRuntimeDirectoryLoading: () => false,
  shouldShowHostRuntimeConnectionWarning: () => false,
  hasConfiguredLocalDaemonOverride: () => false,
  readInitialDaemonConnectionHint: () => null,
  getHostRuntimeConnectionStatusSince: () => null,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({}),
  useHostRuntimeConnectionStatus: () => "online",
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHosts: () => [],
  useHostRegistryStatus: () => "ready",
  useHostRegistryLoaded: () => true,
  useHostConfirmation: () => ({}),
  useHostMutations: () => ({}),
}));
vi.mock("../device-store", () => ({
  dotsRepository: {
    change: (update: (data: DotsData) => DotsData) => {
      store.data = update(store.data as DotsData);
      store.snapshot = null;
      notifyStore();
      return true;
    },
    getSnapshot: () => (store.snapshot ??= { data: store.data, status: "saved", ready: true }),
    flush: async () => undefined,
    subscribe: (listener: () => void) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  store.listeners.clear();
  vi.unstubAllGlobals();
});

function device(): DotsData {
  return {
    ...emptyDotsData(),
    selectedSpaceId: "notes",
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: "notes" }],
    spaces: [{ id: "notes", name: "Notes", description: "" }],
    projects: [{ id: "launch", name: "Launch", spaceId: "notes", dotIds: ["writer"] }],
  } as unknown as DotsData;
}

const calls = {
  showBot: vi.fn(),
  showBotPanel: vi.fn(),
  showRoutines: vi.fn(),
  showSpace: vi.fn(),
  openChat: vi.fn(),
  openRoom: vi.fn(),
};

function Place() {
  const snapshot = useSyncExternalStore(
    (listener) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    () =>
      (store.snapshot ??= { data: store.data, status: "saved", ready: true }) as { data: DotsData },
  );
  return <ProjectsPlace data={snapshot.data} {...calls} />;
}

async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  store.data = device();
  store.snapshot = null;
  for (const call of Object.values(calls)) call.mockClear();
  const container = document.createElement("div");
  Object.assign(container.style, { height: "900px", width: "960px", display: "flex" });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <Place />
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

const data = () => store.data as DotsData;
const notifyStore = () => store.listeners.forEach((listener) => listener());

describe("Projects in the new layout", () => {
  it("lists the project, and its settings hold the Tasks overview with a card for each assigned Bot", async () => {
    await mount();
    await expect.element(page.getByTestId("bots-next-projects")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-launch")).toBeVisible();
    await page.getByRole("button", { name: "Project settings: Launch" }).click();
    await expect.element(page.getByText("Tasks", { exact: true })).toBeInTheDocument();
    await expect.element(page.getByTestId("bot-project-tasks-writer")).toBeInTheDocument();
    await expect
      .element(page.getByText("No saved agent conversation for this bot"))
      .toBeInTheDocument();
  });

  it("opens a project's Space in the Spaces place, and its shared room in this layout", async () => {
    await mount();
    await page.getByRole("button", { name: "Open project room: Launch" }).click();
    expect(calls.openRoom).toHaveBeenCalledWith("launch");
    await page.getByRole("button", { name: "Project settings: Launch" }).click();
    await page.getByRole("button", { name: "Open project Space" }).click();
    expect(calls.showSpace).toHaveBeenCalledWith("notes");
  });

  it("makes a new project through the device store", async () => {
    await mount();
    await page.getByRole("button", { name: "New project" }).click();
    await expect.poll(() => data().projects?.length).toBe(2);
  });
});
