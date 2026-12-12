import { withComposerTestDouble } from "./testing/composer-test-double";
import React, { type ComponentProps, act, useMemo, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { CommandCenterProvider } from "@/command-center/provider";
import { DotsWorkspace } from "./workspace";
import { createDotsRepository } from "./repository";
import { emptyDotsData } from "./model";
import type { DotsWorkspaceActions } from "./dot-home";
import type { BotsScopedFooterActions } from "./footer-scope";

const appearance = vi.hoisted(() => ({ mode: "dark" }));
function noop() {}
const manageConnections = vi.fn();
// Confirmation answers no unless a test says yes.
const confirmAction = vi.fn(async (_input: unknown) => false);
const conversationArea = <div style={{ padding: 24, flex: 1 }}>Conversation area</div>;
const chat = (draftId: string, dotId: string, title: string, createdAt: number) => ({
  draftId,
  dotId,
  pageId: null,
  title,
  createdAt,
  serverId: null,
  workspaceId: null,
  agentId: null,
});

/** Captures only when a run asks for them (VITE_AMBLE_PANE_SHOTS names the folder). */
async function shot(name: string) {
  const dir = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  if (dir) await page.screenshot({ path: `${dir}/sidebar-board-${name}.png` });
}

async function frame() {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

function pointerAt(type: string, x: number, y: number, buttons = 1) {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons,
    isPrimary: true,
    pointerId: 1,
  });
}

function centerOf(element: Element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

type SettingsRequest = NonNullable<ComponentProps<typeof DotsWorkspace>["settingsRequest"]>;

async function mount(
  width: number,
  conversationKey: string | null = null,
  footerActions?: BotsScopedFooterActions,
  extraActions: Partial<DotsWorkspaceActions> = {},
  useExtraProps: () => Partial<ComponentProps<typeof DotsWorkspace>> = () => ({}),
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 800);
  let stored: string | null = null;
  const repository = createDotsRepository({
    getItem: async () => stored,
    setItem: async (_k, v) => {
      stored = v;
    },
    removeItem: async () => {
      stored = null;
    },
  });
  await repository.load();
  repository.change(
    () =>
      ({
        ...emptyDotsData(),
        selectedDotId: "seo",
        dots: [
          { id: "job", name: "Bot: auto job applier", instructions: "", spaceId: null },
          {
            id: "seo",
            name: "Growth: SEO and content",
            instructions: "Plans SEO topics.\nSecond line ignored.",
            spaceId: "growth",
            authorizedSpaceIds: ["growth"],
          },
          {
            id: "videos",
            name: "Growth: daily videos",
            instructions: "## Scripts daily videos\nMore detail.",
            spaceId: null,
            authorizedSpaceIds: [],
          },
        ],
        spaces: [{ id: "growth", name: "Growth plan", description: "" }],
        pages: [
          {
            id: "calendar",
            spaceId: "growth",
            parentId: null,
            title: "Editorial calendar",
            content: "Sample page content",
            revision: 1,
            updatedAt: 1793400000000,
          },
        ],
        projects: [
          { id: "p1", name: "Growth", spaceId: "growth", dotIds: ["seo", "videos"] },
          { id: "p2", name: "Job hunt", spaceId: null, dotIds: ["job"] },
        ],
        tasks: { job: "Research a public page" },
        chats: [
          chat("c1", "seo", "Growth: SEO and content", 1793400000000),
          chat("c2", "seo", "Keyword gaps for the blog", 1793300000000),
          chat("c3", "seo", "Landing page rewrite", 1793200000000),
          chat("c4", "videos", "Growth: daily videos", 1793100000000),
        ],
      }) as never,
  );
  function Fixture() {
    const extraProps = useExtraProps();
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "created",
          confirm: (input) => confirmAction(input),
          prepareChat: noop,
          schedules: noop,
          knowledge: noop,
          computerConnections: manageConnections,
          ...extraActions,
        },
        () => repository.getSnapshot().data,
      ),
    );
    return (
      <CommandCenterProvider>
        <DotsWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={noop}
          copyBackup={noop}
          reloadSaved={noop}
          conversation={conversationArea}
          conversationKey={conversationKey}
          footerActions={footerActions}
          {...extraProps}
        />
      </CommandCenterProvider>
    );
  }
  const container = document.createElement("div");
  document.body.append(container);
  Object.assign(container.style, { height: "100vh", display: "flex" });
  const root = createRoot(container);
  await act(async () => root.render(<Fixture />));
  return async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  };
}

test("sidebar lists bots and projects like a message board", async () => {
  const cleanup = await mount(1440);
  try {
    await expect.element(page.getByTestId("bot-board")).toBeVisible();
    await expect.element(page.getByTestId("bot-board-project-p1")).toBeVisible();
    await expect.element(page.getByTestId("bot-board-bot-seo")).toBeVisible();
    await expect.element(page.getByTestId("bot-group-avatar").first()).toBeVisible();
    // One list: no separate Bots/Projects tabs, no New chat, no Recent chats.
    for (const gone of ["Bots", "Projects", "New chat", "RECENT CHATS"])
      await expect.element(page.getByText(gone, { exact: true })).not.toBeInTheDocument();
    for (const id of ["schedules", "knowledge", "settings"])
      await expect.element(page.getByTestId(`bot-footer-${id}`)).toBeVisible();
    // Clear chat links moved into the Chords settings panel.
    await expect.element(page.getByTestId("bot-footer-clear-links")).not.toBeInTheDocument();
    await expect.element(page.getByText("More", { exact: true })).not.toBeInTheDocument();
    await shot("1-root");
  } finally {
    await cleanup();
  }
});

test("reordering a bot chat saves the Messages position without opening it", async () => {
  const cleanup = await mount(1440);
  try {
    const rowIds = () =>
      Array.from(document.querySelectorAll('[data-testid^="bot-board-row-"]')).map((element) =>
        element.getAttribute("data-testid"),
      );
    expect(rowIds()).toEqual([
      "bot-board-row-project-p1",
      "bot-board-row-bot-seo",
      "bot-board-row-bot-videos",
      "bot-board-row-project-p2",
      "bot-board-row-bot-job",
    ]);
    const source = page
      .getByRole("button", { name: "Reorder Bot: auto job applier", exact: true })
      .element() as HTMLElement;
    source.focus();
    source.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => expect(source.getAttribute("aria-pressed")).toBe("true"));
    for (const code of ["ArrowUp", "ArrowUp"]) {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: code, code, bubbles: true, cancelable: true }),
      );
      await frame();
    }
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() =>
      expect(rowIds()).toEqual([
        "bot-board-row-project-p1",
        "bot-board-row-bot-seo",
        "bot-board-row-bot-job",
        "bot-board-row-bot-videos",
        "bot-board-row-project-p2",
      ]),
    );
    await expect.element(page.getByTestId("bot-board")).toBeVisible();
    await expect.element(page.getByTestId("bot-scope-navigation")).not.toBeInTheDocument();
    await shot("10-reordered");
  } finally {
    await cleanup();
  }
});

test("pointer drag moves a bot chat over another row and saves the order", async () => {
  const cleanup = await mount(1440);
  try {
    const rowIds = () =>
      Array.from(document.querySelectorAll('[data-testid^="bot-board-row-"]')).map((element) =>
        element.getAttribute("data-testid"),
      );
    const source = page
      .getByRole("button", { name: "Reorder Bot: auto job applier", exact: true })
      .element();
    const target = page.getByTestId("bot-board-row-bot-seo").element();
    const from = centerOf(source);
    const to = centerOf(target);
    await act(async () => {
      source.dispatchEvent(pointerAt("pointerdown", from.x, from.y));
      source.dispatchEvent(pointerAt("mousedown", from.x, from.y));
    });
    await frame();
    await act(async () => {
      document.dispatchEvent(pointerAt("mousemove", from.x, from.y + 12));
    });
    await vi.waitFor(() => expect(source.getAttribute("aria-pressed")).toBe("true"));
    await frame();
    await act(async () => {
      document.dispatchEvent(pointerAt("mousemove", to.x, to.y));
    });
    await frame();
    await act(async () => {
      document.dispatchEvent(pointerAt("mouseup", to.x, to.y, 0));
    });
    await vi.waitFor(() =>
      expect(rowIds()).toEqual([
        "bot-board-row-project-p1",
        "bot-board-row-bot-job",
        "bot-board-row-bot-seo",
        "bot-board-row-bot-videos",
        "bot-board-row-project-p2",
      ]),
    );
    await expect.element(page.getByTestId("bot-scope-navigation")).not.toBeInTheDocument();
  } finally {
    await cleanup();
  }
});

test("project room shows the org chart in the sidebar and keeps the main sidebar", async () => {
  const cleanup = await mount(1440);
  try {
    await page.getByRole("button", { name: "Open project Growth", exact: true }).click();
    await expect.element(page.getByTestId("bot-project-room")).toBeVisible();
    // No bot is running, so the header shows the Coordinator for the room.
    await expect.element(page.getByTestId("bot-project-room-header")).toBeVisible();
    await expect
      .element(page.getByTestId("bot-project-room-working").getByRole("button"))
      .toBeVisible();

    // Project settings moved into the sidebar: there is no separate Manage project button.
    await expect
      .element(page.getByRole("button", { name: "Manage project", exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByTestId("bot-project-sidebar")).toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Bots project name", exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("Org chart", { exact: true })).toBeVisible();
    await expect.element(page.getByTestId("bot-project-org-bot-seo")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-org-bot-videos")).toBeVisible();
    // The org chart already lists the members, so the sidebar has no separate member list,
    // and the org chart comes before the project name and the Pages row.
    await expect.element(page.getByTestId("bot-project-room-bots")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("bot-project-pages-row")).toBeVisible();
    await shot("2-project-room");

    // The main sidebar stays; no per-bot chat list replaces it, and no Back is needed.
    await expect.element(page.getByTestId("bot-board")).toBeVisible();
    await expect.element(page.getByTestId("bot-scope-navigation")).not.toBeInTheDocument();
    await shot("3-bot-in-project");
  } finally {
    await cleanup();
  }
});

test("project sidebar opens Pages from a row and Back returns to settings", async () => {
  const cleanup = await mount(1440);
  try {
    await page.getByRole("button", { name: "Open project Growth", exact: true }).click();
    await expect.element(page.getByTestId("bot-project-room")).toBeVisible();
    await expect.element(page.getByTestId("bot-conversation-landing")).toBeVisible();
    await expect
      .element(page.getByText("Growth Coordinator", { exact: true }).first())
      .toBeVisible();
    // Bots look pages up with tools; there is no per-chat page picker.
    await expect.element(page.getByText("Page to include")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("bot-project-sidebar")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-pages")).not.toBeInTheDocument();

    await page.getByTestId("bot-project-pages-row").click();
    await expect.element(page.getByTestId("bot-project-pages")).toBeVisible();
    await expect.element(page.getByText("Editorial calendar")).toBeVisible();
    await shot("8-coordinator-and-pages");

    await page.getByTestId("bot-project-pages-back").click();
    await expect.element(page.getByTestId("bot-project-sidebar")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-pages")).not.toBeInTheDocument();

    await page.getByTestId("bot-project-sidebar-close").click();
    await expect.element(page.getByTestId("bot-project-sidebar")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("bot-conversation-landing")).toBeVisible();
    await page.getByTestId("bot-project-settings-toggle").click();
    await expect.element(page.getByTestId("bot-project-sidebar")).toBeVisible();

    await page.getByTestId("bot-project-pages-row").click();
    await page.getByTestId("bot-project-page-calendar").click();
    await expect.element(page.getByTestId("bot-conversation-landing")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("bot-project-pages")).toBeVisible();
    await shot("9-page-open");
  } finally {
    await cleanup();
  }
});

test("project sidebar lists the Coordinator's chats like a bot's Chats group", async () => {
  const asked: string[] = [];
  const cleanup = await mount(1440, null, {
    renderConnectedFor: ({ dotId }) => {
      asked.push(dotId);
      return <div data-testid="coordinator-chat-list">Coordinator chats</div>;
    },
  });
  try {
    await page.getByRole("button", { name: "Open project Growth", exact: true }).click();
    await expect.element(page.getByTestId("bot-project-sidebar")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-chats")).toBeVisible();
    await expect.element(page.getByTestId("coordinator-chat-list")).toBeVisible();
    expect(asked).toContain("coordinator-p1");
  } finally {
    await cleanup();
  }
});

test("Bot tools follow the open scope: a Bot uses its own, a room its Coordinator, the overview the global ones", async () => {
  const memoriesFor = vi.fn();
  const schedulesFor = vi.fn();
  const asked: string[] = [];
  const footer: BotsScopedFooterActions = {
    memoriesFor,
    schedulesFor,
    renderConnectedFor: ({ dotId }) => {
      asked.push(dotId);
      return null;
    },
  };
  let cleanup = await mount(1440, null, footer);
  try {
    // An open Bot: its settings bar opens that Bot's own Memories & research and chats.
    await page.getByTestId("bot-board-bot-seo").click();
    await page.getByRole("button", { name: "More actions for Growth: SEO and content" }).click();
    // The roster's Change pet opens the Bot's settings, where the pet picker lives.
    await page.getByText("Change pet").click();
    await page.getByTestId("bot-settings-memories-open").click();
    expect(memoriesFor).toHaveBeenLastCalledWith("seo");
    expect(asked).toContain("seo");
    expect(asked).not.toContain("coordinator-p1");
  } finally {
    await cleanup();
  }
  asked.length = 0;
  cleanup = await mount(1440, null, footer);
  try {
    // A project room: its sidebar asks for the Coordinator's chats, never a member's.
    await page.getByRole("button", { name: "Open project Growth", exact: true }).click();
    await expect.element(page.getByTestId("bot-project-sidebar")).toBeVisible();
    await vi.waitFor(() => expect(asked).toContain("coordinator-p1"));
    expect(asked.filter((id) => id !== "coordinator-p1")).toEqual([]);

    // The footer opens the global Scheduled & activity page, not one Bot's schedules.
    await page.getByTestId("bot-footer-schedules").click();
    await expect.element(page.getByTestId("bot-activity-page")).toBeVisible();
    expect(schedulesFor).not.toHaveBeenCalled();
  } finally {
    await cleanup();
  }
});

test("on a phone the menu button opens the main menu from the overview and returns there from a Bot", async () => {
  const mainMenu = vi.fn();
  const cleanup = await mount(390, null, undefined, { mainMenu });
  try {
    const menu = page.getByRole("button", { name: "Toggle Bots navigation", exact: true });
    // The open Bot's menu button returns to the Bots overview first.
    await menu.click();
    await expect.element(page.getByTestId("bots-overview")).toBeVisible();
    expect(mainMenu).not.toHaveBeenCalled();
    // From the overview, the same button opens the app's main menu.
    await menu.click();
    await vi.waitFor(() => expect(mainMenu).toHaveBeenCalledTimes(1));
  } finally {
    await cleanup();
  }
});

test("project sidebar has no Chats group when the Coordinator has no connected chat", async () => {
  const cleanup = await mount(1440, null, { renderConnectedFor: () => null });
  try {
    await page.getByRole("button", { name: "Open project Growth", exact: true }).click();
    await expect.element(page.getByTestId("bot-project-sidebar")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-chats")).not.toBeInTheDocument();
  } finally {
    await cleanup();
  }
});

test("a settings button closes the popup before opening what lies under it", async () => {
  const cleanup = await mount(1440);
  try {
    await page.getByTestId("bot-footer-settings").click();
    await expect.element(page.getByTestId("bot-settings-connections")).toBeVisible();
    await page.getByRole("button", { name: "Manage connections" }).click();
    await expect.element(page.getByTestId("bot-settings-connections")).not.toBeInTheDocument();
    expect(manageConnections).toHaveBeenCalledTimes(1);
  } finally {
    await cleanup();
  }
});

test("plus menu adds a bot or a project", async () => {
  // A new project makes its own Space, so it asks first; this person says yes.
  const confirm = vi.fn(async () => true);
  const cleanup = await mount(1440, null, undefined, { confirm });
  try {
    await page.getByTestId("bot-board-add").click();
    await shot("6-add-menu");
    await page.getByTestId("bot-board-new-project").click();
    expect(confirm).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: "Create project?",
        confirmLabel: "Create project",
        destructive: false,
      }),
    );
    await expect.element(page.getByText("Project settings")).toBeVisible();
    await shot("7-new-project");
  } finally {
    await cleanup();
  }
});

test("compact width keeps the same flow", async () => {
  const cleanup = await mount(390);
  try {
    await page.getByRole("button", { name: "Toggle Bots navigation", exact: true }).click();
    await expect.element(page.getByTestId("bots-overview")).toBeVisible();
    await shot("5-compact-root");
  } finally {
    await cleanup();
  }
});

// lucide-react has no `Summary` icon, which the chat stream imports from the native package.
vi.mock("lucide-react-native", async () => ({
  ...(await import("lucide-react")),
  Summary: () => null,
}));
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Ellipse",
    "Defs",
    "ClipPath",
    "Stop",
    "LinearGradient",
    "RadialGradient",
    "Mask",
    "Use",
    "Pattern",
    "Text",
    "TSpan",
  ].map((name) => {
    const tag =
      { ClipPath: "clipPath", LinearGradient: "linearGradient", RadialGradient: "radialGradient" }[
        name
      ] ?? name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  const XmlSvg = () => null;
  return { ...components, SvgXml: XmlSvg, SvgCss: XmlSvg, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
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
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key === "common.actions.close"
        ? "Close"
        : key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name]),
  }),
}));

test("the Bot settings pane takes turns with what else holds the right-hand side", async () => {
  let openOther = () => undefined as void;
  let openSettings = () => undefined as void;
  const cleanup = await mount(1440, null, undefined, {}, () => {
    const [otherOpen, setOtherOpen] = useState(false);
    const [request, setRequest] = useState<SettingsRequest | null>(null);
    openOther = () => setOtherOpen(true);
    openSettings = () => setRequest({ key: "computer", dotId: "seo", group: "computer" });
    const sidePane = useMemo(
      () => ({ open: otherOpen, close: () => setOtherOpen(false) }),
      [otherOpen],
    );
    return {
      settingsRequest: request,
      onSettingsRequestApplied: () => setRequest(null),
      sidePane,
      pagesOpen: otherOpen,
      pagesBeside: true,
      pages: <div>Live call</div>,
    };
  });
  try {
    await act(async () => openSettings());
    await expect.element(page.getByTestId("bot-settings-pane")).toBeVisible();
    await act(async () => openOther());
    await expect.element(page.getByText("Live call", { exact: true })).toBeVisible();
    await expect.element(page.getByTestId("bot-settings-pane")).not.toBeInTheDocument();
    await act(async () => openSettings());
    await expect.element(page.getByTestId("bot-settings-pane")).toBeVisible();
    await expect.element(page.getByText("Live call", { exact: true })).not.toBeVisible();
  } finally {
    await cleanup();
  }
});
