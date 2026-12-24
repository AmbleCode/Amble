// Spaces in the new Bots layout: the library of a Space, a page open for reading, a new page and a
// new Space, and a page's chat, through Amble's own library and page document over the device Bots
// store. A chat already made from a page is shown in its Bot's place; starting one still goes to the
// Amble's own.
import React, { act, useSyncExternalStore } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { buildDraftStoreKey, buildNewWorkspaceDraftKey } from "@/stores/draft-keys";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useDraftStore } from "@/stores/draft-store";
import { emptyDotsData, type DotsData } from "../model";
import { preparePageChat } from "./page-chat";
import { SpacesPlace } from "./spaces-place";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
// The computer a linked page chat lives on: none until a test connects one.
const host = vi.hoisted(() => ({
  client: null as null | {
    fetchAgent(input: { agentId: string }): Promise<{ agent: { id: string; workspaceId: string } }>;
  },
}));
const store = vi.hoisted(() => ({
  data: null as unknown,
  snapshot: null as unknown,
  listeners: new Set<() => void>(),
}));

vi.mock("@/stores/navigation-active-workspace-store", { spy: true });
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
    getClient: () => host.client,
    getSnapshot: () => ({}),
  }),
  isHostRuntimeConnected: () => host.client !== null,
  isHostRuntimeDirectoryLoading: () => false,
  shouldShowHostRuntimeConnectionWarning: () => false,
  hasConfiguredLocalDaemonOverride: () => false,
  readInitialDaemonConnectionHint: () => null,
  getHostRuntimeConnectionStatusSince: () => null,
  useHostRuntimeClient: () => host.client,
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
  host.client = null;
  vi.mocked(navigateToWorkspace).mockReset();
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
  notify(message: string): void;
  leave(): void;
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
      leave={props.leave}
    />
  );
}

async function mount(width = 960, seed: DotsData = device()) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width < 600 ? width : 1200, 900);
  store.data = seed;
  store.snapshot = null;
  vi.mocked(navigateToWorkspace).mockImplementation(() => "");
  const calls = { openChat: vi.fn(), notify: vi.fn(), leave: vi.fn() };
  const container = document.createElement("div");
  Object.assign(container.style, {
    height: "900px",
    width: `${width}px`,
    display: "flex",
    flexDirection: "column",
  });
  document.body.append(container);
  const root = createRegistriesRoot(container);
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

  it("keeps New Space out of the Space tabs, after them, and leaves Close to the sheet", async () => {
    await mount();
    const tablist = document.querySelector<HTMLElement>('[role="tablist"]')!;
    const tabs = [...tablist.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent)).toEqual(
      ["Notes", "Ideas"].map((n) => expect.stringContaining(n)),
    );
    const add = document.querySelector<HTMLElement>('[data-testid="bots-next-space-new"]')!;
    expect(add.getAttribute("role")).toBe("button");
    expect(tablist.contains(add)).toBe(false);
    expect(
      tabs.every((tab) => tab.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(tabs.filter((tab) => tab.getAttribute("aria-selected") === "true")).toHaveLength(1);
    expect(add.getBoundingClientRect().left).toBeGreaterThan(
      tabs[tabs.length - 1].getBoundingClientRect().right,
    );
    expect(document.querySelector('[aria-label^="Close"]')).toBeNull();
  });

  it("on a phone gives search its own line and keeps the pages clear of the controls", async () => {
    await mount(342);
    const box = (element: Element) => element.getBoundingClientRect();
    const search = box(page.getByRole("textbox", { name: "Search pages" }).element());
    const sort = box(page.getByRole("button", { name: /Sort pages/ }).element());
    const grid = box(page.getByRole("button", { name: "Grid" }).element());
    const heading = box(page.getByText("All pages", { exact: true }).element());
    expect(search.bottom).toBeLessThanOrEqual(sort.top);
    expect(sort.right).toBeLessThanOrEqual(grid.left);
    // The chosen order can be read, not only its arrow.
    expect(sort.width).toBeGreaterThan(120);
    expect(heading.top).toBeGreaterThanOrEqual(Math.max(sort.bottom, grid.bottom));
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(342);
  });

  it("on a phone stacks a page, its outline and its chat at full width", async () => {
    await mount(342);
    await page.getByRole("button", { name: "Open page: Launch plan" }).click();
    await page.getByRole("button", { name: "Toggle page outline" }).click();
    await page.getByRole("button", { name: "Chat about this page", exact: true }).click();
    const title = page.getByRole("textbox", { name: "Page title" });
    const question = page.getByLabelText("Page question");
    await expect.element(question).toBeVisible();
    const article = title.element().getBoundingClientRect();
    const chat = question.element().getBoundingClientRect();
    expect(article.width).toBeGreaterThan(280);
    expect(chat.width).toBeGreaterThan(280);
    // The whole page, its editor included, ends before the chat begins.
    const editor = document.querySelector('[contenteditable="true"]')!.getBoundingClientRect();
    const talk = page.getByText("Page conversation").element().getBoundingClientRect();
    expect(editor.bottom).toBeLessThanOrEqual(talk.top);
    expect(chat.top).toBeGreaterThan(article.bottom);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(342);
  });

  /** The page as a chat wrote it, with that chat's computer connected. */
  function written(chats: DotsData["chats"] = []): DotsData {
    host.client = {
      fetchAgent: async ({ agentId }) => ({ agent: { id: agentId, workspaceId: "w1" } }),
    };
    const seed = device();
    const provenance = { serverId: "host", agentId: "agent-1", workspaceId: "w1" };
    return {
      ...seed,
      chats,
      pages: [{ ...seed.pages[0]!, provenance }],
    } as unknown as DotsData;
  }

  async function openSourceChat() {
    await page.getByRole("button", { name: "Open page: Launch plan" }).click();
    await page.getByRole("button", { name: "More page actions" }).click();
    await page.getByTestId("bot-page-source-chat").click();
  }

  for (const width of [960, 342]) {
    it(`${width}px: opens the chat that made a page where it ran, closing what Spaces is shown in`, async () => {
      const calls = await mount(width, written());
      await openSourceChat();
      await expect.poll(() => vi.mocked(navigateToWorkspace).mock.calls.length).toBe(1);
      expect(navigateToWorkspace).toHaveBeenCalledWith({
        serverId: "host",
        workspaceId: "w1",
        target: { kind: "agent", agentId: "agent-1" },
      });
      expect(calls.leave).toHaveBeenCalledTimes(1);
      expect(calls.openChat).not.toHaveBeenCalled();
    });
  }

  it("shows a Bot's own source chat in that Bot's place instead", async () => {
    const chat = { draftId: "c1", dotId: "writer", serverId: "host", agentId: "agent-1" };
    const calls = await mount(960, written([chat] as unknown as DotsData["chats"]));
    await openSourceChat();
    await expect.poll(() => calls.openChat.mock.calls.length).toBe(1);
    expect(calls.openChat.mock.calls[0][0]).toMatchObject(chat);
    expect(navigateToWorkspace).not.toHaveBeenCalled();
  });

  it("moves between Space tabs with the arrow keys", async () => {
    await mount();
    document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')!.focus();
    await page.getByRole("tab", { selected: true }).first().click();
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => data().selectedSpaceId).not.toBe("notes");
  });

  async function askPageChat() {
    await page.getByRole("button", { name: "Open page: Launch plan" }).click();
    await expect.poll(() => data().selectedPageId).toBe("p1");
    await page.getByRole("button", { name: "Chat about this page", exact: true }).click();
    await page.getByLabelText("Page question").fill("Summarise the plan");
    await page.getByRole("button", { name: "Prepare page chat" }).click();
  }

  it("starts a page's chat here: the draft keeps the page and the question, the chat opens in its Bot's place, nothing is sent", async () => {
    const calls = await mount();
    await askPageChat();
    await expect.poll(() => calls.openChat.mock.calls.length).toBe(1);
    const chat = calls.openChat.mock.calls[0][0] as { draftId: string; dotId: string };
    expect(chat).toMatchObject({
      dotId: "writer",
      pageId: "p1",
      title: "Summarise the plan",
      pageRevision: 1,
      serverId: null,
      agentId: null,
    });
    expect(data().chats).toHaveLength(1);
    expect(
      useDraftStore.getState().getDraftInput(buildNewWorkspaceDraftKey(chat.draftId))?.text,
    ).toBe("Summarise the plan");
    expect(calls.notify).not.toHaveBeenCalled();
  });

  it("at the chat limit the page says so and will not start one; the guard itself writes nothing", async () => {
    const calls = await mount();
    const full = Array.from({ length: 512 }, (_unused, index) => ({
      draftId: `old-${index}`,
      dotId: "writer",
      pageId: null,
      title: "",
      createdAt: index,
      serverId: null,
      workspaceId: null,
      agentId: null,
    }));
    store.data = { ...data(), chats: full };
    store.snapshot = null;
    notifyStore();
    await page.getByRole("button", { name: "Open page: Launch plan" }).click();
    await expect.poll(() => data().selectedPageId).toBe("p1");
    await page.getByRole("button", { name: "Chat about this page", exact: true }).click();
    await page.getByLabelText("Page question").fill("Summarise the plan");
    await expect.element(page.getByRole("button", { name: "Prepare page chat" })).toBeDisabled();
    const state = data();
    const result = await preparePageChat(state.dots[0], "Summarise the plan", state.pages[0]);
    expect(result).toBe("limit");
    expect(data().chats).toHaveLength(512);
    expect(calls.openChat).not.toHaveBeenCalled();
  });

  it("continues a page chat: a chat not yet sent just opens, a linked one gets the page added to its unsent message once", async () => {
    const calls = await mount();
    await page.getByRole("button", { name: "Open page: Launch plan" }).click();
    await expect.poll(() => data().selectedPageId).toBe("p1");
    store.data = {
      ...data(),
      chats: [{ draftId: "page-chat", dotId: "writer", pageId: "p1", title: "Plan", createdAt: 3 }],
    };
    store.snapshot = null;
    notifyStore();
    await page.getByRole("button", { name: "Chat about this page", exact: true }).click();
    await page.getByRole("button", { name: "Continue page chat" }).click();
    await expect.poll(() => calls.openChat.mock.calls.length).toBe(1);
    expect(calls.openChat).toHaveBeenCalledWith(expect.objectContaining({ draftId: "page-chat" }));

    host.client = {
      fetchAgent: async ({ agentId }) => ({ agent: { id: agentId, workspaceId: "ws-1" } }),
    };
    store.data = {
      ...data(),
      chats: [
        {
          draftId: "page-chat",
          dotId: "writer",
          pageId: "p1",
          title: "Plan",
          createdAt: 3,
          serverId: "host-1",
          workspaceId: "ws-1",
          agentId: "agent-1",
        },
      ],
    };
    store.snapshot = null;
    notifyStore();
    await page.getByRole("button", { name: "Continue page chat" }).click();
    await expect.poll(() => calls.openChat.mock.calls.length).toBe(2);
    const staged = () =>
      useDraftStore
        .getState()
        .getDraftInput(buildDraftStoreKey({ serverId: "host-1", agentId: "agent-1" }))?.text ?? "";
    expect(staged()).toContain("Ship it.");
    expect(calls.notify).not.toHaveBeenCalled();
  });
});
