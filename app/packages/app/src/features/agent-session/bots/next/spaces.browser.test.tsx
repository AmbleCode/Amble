// Spaces in the new Bots layout: the library of a Space, a page open for reading, a new page and a
// new Space, and a page's chat, through Amble's own library and page document over the device Bots
// store. A chat already made from a page is shown in its Bot's place; starting one still goes to the
// current layout.
import React, { act, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type DotsData } from "../model";
import { SpacesPlace } from "./spaces-place";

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
vi.mock("@/runtime/host-runtime", () => ({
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
  useHostRuntimeConnectionStatuses: () => ({}),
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
    tab: "spaces",
    selectedSpaceId: "notes",
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: "notes" }],
    spaces: [
      { id: "notes", name: "Notes", description: "" },
      { id: "ideas", name: "Ideas", description: "" },
    ],
    pages: [
      {
        id: "p1",
        spaceId: "notes",
        parentId: null,
        title: "Launch plan",
        content: "Ship it.",
        createdAt: 1,
        updatedAt: 2,
        revision: 1,
      },
    ],
  } as unknown as DotsData;
}

function Place(props: {
  openChat(chat: unknown): void;
  openInCurrent(botId?: string): void;
  notify(message: string): void;
}) {
  const snapshot = useSyncExternalStore(
    (listener) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    () =>
      (store.snapshot ??= { data: store.data, status: "saved", ready: true }) as { data: DotsData },
  );
  return (
    <SpacesPlace
      data={snapshot.data}
      hosts={[]}
      notify={props.notify}
      openChat={props.openChat}
      openInCurrent={props.openInCurrent}
      close={noClose}
    />
  );
}

async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  store.data = device();
  store.snapshot = null;
  const calls = { openChat: vi.fn(), openInCurrent: vi.fn(), notify: vi.fn() };
  const container = document.createElement("div");
  Object.assign(container.style, { height: "900px", width: "960px", display: "flex" });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <>
        <ReducedMotionConfig mode={ReduceMotion.Always} />
        <Place {...calls} />
      </>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return calls;
}

const inNotes = (row: { spaceId: string }) => row.spaceId === "notes";
const data = () => store.data as DotsData;
const notifyStore = () => store.listeners.forEach((listener) => listener());
const notesPages = () => data().pages.filter(inNotes).length;
const noClose = () => undefined;

describe("Spaces in the new layout", () => {
  it("shows the selected Space's library and switches Space from the bar", async () => {
    await mount();
    await expect.element(page.getByTestId("bots-next-spaces")).toBeVisible();
    await expect.element(page.getByText("Launch plan")).toBeVisible();
    await page.getByTestId("bots-next-space-ideas").click();
    await expect.poll(() => data().selectedSpaceId).toBe("ideas");
    expect(document.body.textContent).not.toContain("Launch plan");
  });

  it("makes a new page in the Space, and a new Space", async () => {
    await mount();
    await page.getByRole("button", { name: "New page", exact: true }).click();
    await expect.poll(() => notesPages()).toBe(2);
    expect(data().selectedPageId).toBeTruthy();
    await page.getByTestId("bots-next-space-new").click();
    await expect.poll(() => data().spaces.length).toBe(3);
  });

  it("opens a page; a page chat that exists opens in its Bot's place, and a new one goes to the current layout", async () => {
    const calls = await mount();
    await page.getByRole("button", { name: "Open page: Launch plan" }).click();
    await expect.poll(() => data().selectedPageId).toBe("p1");
    await page.getByRole("button", { name: "Chat about this page", exact: true }).click();
    await page.getByLabelText("Page question").fill("Summarise the plan");
    await page.getByRole("button", { name: "Prepare page chat" }).click();
    expect(calls.openInCurrent).toHaveBeenCalledWith("writer");
    expect(calls.notify).toHaveBeenCalledWith(
      "Starting a page chat opens in the current layout for now.",
    );
    // With a chat already made from this page, Continue shows it in its Bot's place.
    store.data = {
      ...data(),
      chats: [{ draftId: "page-chat", dotId: "writer", pageId: "p1", title: "Plan", createdAt: 3 }],
    };
    store.snapshot = null;
    notifyStore();
    await page.getByRole("button", { name: "Continue page chat" }).click();
    expect(calls.openChat).toHaveBeenCalledWith(expect.objectContaining({ draftId: "page-chat" }));
  });
});
