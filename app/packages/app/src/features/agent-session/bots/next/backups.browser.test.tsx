// Backups, connections and advanced in the new Bots layout: the same blocks Bots settings holds in
// the current layout, over the same owners. Backup & restore keeps its review before anything is
// changed, Clear chat links asks first and only a yes clears them, the computer Spaces import goes
// to Amble's own import for the computer chosen, and the connections buttons go to the computer's
// Connections page and Bots settings.
import React, { act, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { emptyDotsData, type DotChat, type DotsData } from "../model";
import { BackupsPlace } from "./backups-place";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const store = vi.hoisted(() => ({
  data: null as unknown,
  snapshot: null as unknown,
  listeners: new Set<() => void>(),
}));
const owners = vi.hoisted(() => ({
  confirm: vi.fn(async (_input: unknown) => false),
  push: vi.fn(),
  importHostSpaces: vi.fn(async (_serverId: string) => undefined),
}));
function notifyStore() {
  for (const listener of store.listeners) listener();
}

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

vi.mock("expo-router", () => ({ router: { push: owners.push } }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: owners.confirm }));
vi.mock("./bot-removal", () => ({
  framePageActions: () => ({ importHostSpaces: owners.importHostSpaces }),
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

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  owners.confirm.mockReset();
  owners.confirm.mockImplementation(async () => false);
  owners.push.mockReset();
  owners.importHostSpaces.mockReset();
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  store.listeners.clear();
  vi.unstubAllGlobals();
});

function chat(): DotChat {
  return {
    draftId: "c1",
    dotId: "writer",
    pageId: null,
    title: "Notes",
    createdAt: 1,
    serverId: "host",
    workspaceId: "w",
    agentId: "a1",
  };
}

function device(withChat = true): DotsData {
  return {
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    chats: withChat ? [chat()] : [],
  } as unknown as DotsData;
}

const HOSTS = [
  { serverId: "host", label: "Studio Mac", available: true },
  { serverId: "off", label: "Old PC", available: false },
];

function Place(props: { notify(message: string): void; showBotsSettings(): void; close(): void }) {
  const snapshot = useSyncExternalStore(
    (listener) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    () =>
      (store.snapshot ??= { data: store.data, status: "saved", ready: true }) as { data: DotsData },
  );
  return <BackupsPlace data={snapshot.data} hosts={HOSTS} {...props} />;
}

async function mount(width = 1200, withChat = true) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  store.data = device(withChat);
  store.snapshot = null;
  const calls = { notify: vi.fn(), showBotsSettings: vi.fn(), close: vi.fn() };
  const container = document.createElement("div");
  Object.assign(container.style, {
    height: "900px",
    width: `${Math.min(width, 640)}px`,
    display: "flex",
  });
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

const chats = () => (store.data as DotsData).chats.length;

describe("Backups, connections and advanced in the new layout", () => {
  for (const width of [1200, 390]) {
    it(`${width}px: shows the connections note, Backup & restore, Clear chat links and the Spaces import`, async () => {
      await mount(width);
      await expect.element(page.getByTestId("bots-next-backups")).toBeVisible();
      await expect.element(page.getByText("Connections", { exact: true })).toBeVisible();
      await expect.element(page.getByText("Backup & restore")).toBeVisible();
      await expect.element(page.getByTestId("song-settings-clear-links")).toBeVisible();
      await expect.element(page.getByText("Import computer Spaces")).toBeVisible();
    });
  }

  it("opens the backup panel with nothing changed, and its review comes before any restore", async () => {
    await mount();
    const before = JSON.stringify(store.data);
    await page.getByText("Backup & restore").click();
    await expect.element(page.getByLabelText("Bots backup JSON")).toBeVisible();
    expect(JSON.stringify(store.data)).toBe(before);
  });

  it("Clear chat links asks first: no keeps the links, yes clears them", async () => {
    await mount();
    expect(chats()).toBe(1);
    await page.getByTestId("song-settings-clear-links").click();
    await expect.poll(() => owners.confirm.mock.calls.length).toBe(1);
    expect(owners.confirm.mock.calls[0]![0]).toMatchObject({ destructive: true });
    expect(chats()).toBe(1);
    owners.confirm.mockImplementation(async () => true);
    await page.getByTestId("song-settings-clear-links").click();
    await expect.poll(chats).toBe(0);
  });

  it("offers Clear chat links only while there are links", async () => {
    await mount(1200, false);
    await expect.element(page.getByTestId("bots-next-backups")).toBeVisible();
    expect(document.querySelector('[data-testid="song-settings-clear-links"]')).toBeNull();
  });

  it("imports the Spaces of the computer chosen, and nothing before one is chosen", async () => {
    await mount();
    const button = page.getByRole("button", { name: "Import computer Spaces" });
    await expect.element(button).toBeDisabled();
    await page.getByText("Choose a computer").first().click();
    // Only a computer that can be reached is offered.
    expect(page.getByText("Old PC").query()).toBeNull();
    await page.getByText("Studio Mac").click();
    await expect.element(button).toBeEnabled();
    expect(owners.importHostSpaces).not.toHaveBeenCalled();
    await button.click();
    await expect.poll(() => owners.importHostSpaces.mock.calls.length).toBe(1);
    expect((owners.importHostSpaces.mock.calls as unknown[][])[0]).toEqual(["host"]);
  });

  it("Manage connections goes to the computer's Connections page, Choose what Bots can use to Bots settings", async () => {
    const calls = await mount();
    await page.getByRole("button", { name: "Manage connections" }).click();
    expect(owners.push).toHaveBeenCalledTimes(1);
    expect(String(JSON.stringify(owners.push.mock.calls[0]![0]))).toContain("host");
    expect(calls.close).toHaveBeenCalledTimes(1);
    await page.getByRole("button", { name: "Choose what Bots can use" }).click();
    expect(calls.showBotsSettings).toHaveBeenCalledTimes(1);
    expect(calls.close).toHaveBeenCalledTimes(2);
  });
});
