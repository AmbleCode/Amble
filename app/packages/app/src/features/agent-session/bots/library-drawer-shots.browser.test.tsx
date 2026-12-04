import { withComposerTestDouble } from "./testing/composer-test-double";
import React, { act, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { DotsWorkspace } from "./workspace";
import { CommandCenterProvider } from "@/command-center/provider";
import { createDotsRepository } from "./repository";
import { emptyDotsData } from "./model";
import { BotsSharedSpecialists } from "./sharing/library";
import type { DotsWorkspaceActions } from "./dot-home";
import type { BotsSharingPorts } from "./sharing/model";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const OUT = "../../../../../../../output/chords-uiux-20261105/library-drawers";
function noop() {}
const ports = {
  request: async () => ({ records: [] }),
  projects: async () => [],
  add: async () => undefined,
  createId: () => "id",
  confirm: async () => true,
} as unknown as BotsSharingPorts;
const account = [
  { serverId: "a", label: "Laptop", available: true },
  { serverId: "b", label: "Studio Mac", available: true },
];
const shared = [
  ...account.slice(0, 1),
  { serverId: "c", label: "Main PC", available: true },
  account[1],
];

const conversationFixture = (
  <div style={{ padding: 24, flex: 1 }}>
    Conversation area (composer, drafts and running work stay mounted)
  </div>
);

async function mount(width: number, drawer: boolean) {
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
  repository.change(() => ({
    ...emptyDotsData(),
    selectedDotId: "researcher",
    dots: [
      { id: "researcher", name: "Researcher", instructions: "", spaceId: null },
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
    ],
    spaces: [],
    chats: [
      {
        draftId: "c1",
        dotId: "researcher",
        pageId: null,
        title: "Weekly planning",
        createdAt: 1793000000000,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
      {
        draftId: "c2",
        dotId: "writer",
        pageId: null,
        title: "Draft the launch post",
        createdAt: 1792900000000,
        serverId: null,
        workspaceId: null,
        agentId: null,
      },
    ],
  }));
  function Fixture() {
    const snapshot = useSyncExternalStore(repository.subscribe, repository.getSnapshot);
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble(
        {
          change: repository.change,
          createId: () => "created",
          confirm: async () => false,
          prepareChat: noop,
          renderSharedSpecialists: (active: boolean) => (
            <>
              <BotsSharedSpecialists
                title="YOUR ACCOUNT"
                hosts={account}
                ports={ports}
                active={active}
              />
              <BotsSharedSpecialists hosts={shared} ports={ports} active={active} />
            </>
          ),
        },
        () => repository.getSnapshot().data,
      ),
    );
    return (
      // The workspace's shortcuts and menus come from the app's command center.
      <CommandCenterProvider>
        <DotsWorkspace
          snapshot={snapshot}
          actions={actions}
          retry={noop}
          copyBackup={noop}
          reloadSaved={noop}
          navigationDrawer={drawer}
          conversation={conversationFixture}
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
const toggle = () => page.getByRole("button", { name: "Toggle Bots navigation", exact: true });

test("shots: current desktop column 1440", async () => {
  const cleanup = await mount(1440, false);
  try {
    await expect.element(page.getByTestId("song-navigation")).toBeVisible();
    await page.screenshot({ path: `${OUT}/1-current-desktop-1440.png` });
  } finally {
    await cleanup();
  }
});
test("shots: prototype drawer closed/open desktop 1440", async () => {
  const cleanup = await mount(1440, true);
  try {
    await page.screenshot({ path: `${OUT}/2-drawer-closed-desktop-1440.png` });
    await toggle().click();
    await expect.element(page.getByTestId("song-navigation")).toBeVisible();
    await page.screenshot({ path: `${OUT}/3-drawer-open-desktop-1440.png` });
    await page
      .getByRole("button", { name: "Close Bots navigation", exact: true })
      .click({ force: true, position: { x: 900, y: 300 } });
    await expect.element(page.getByTestId("song-navigation")).not.toBeInTheDocument();
  } finally {
    await cleanup();
  }
});
test("shots: current compact 390 closed/open (existing sheet)", async () => {
  const cleanup = await mount(390, false);
  try {
    await page.screenshot({ path: `${OUT}/4-current-compact-390-closed.png` });
    await toggle().click();
    // A phone has no navigation sheet: the menu button shows the Bots overview instead.
    await expect.element(page.getByTestId("song-bots-overview")).toBeVisible();
    await page.screenshot({ path: `${OUT}/5-current-compact-390-open.png` });
  } finally {
    await cleanup();
  }
});
test("shots: narrow desktop retains its navigation column at 1000", async () => {
  const cleanup = await mount(1000, false);
  try {
    await expect.element(page.getByTestId("song-navigation")).toBeVisible();
    await expect.element(toggle()).not.toBeInTheDocument();
    await page.screenshot({ path: `${OUT}/6-current-desktop-1000-column.png` });
  } finally {
    await cleanup();
  }
});

vi.mock("lucide-react-native", async () => await import("lucide-react"));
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
  ].map((name) => {
    const tag = name === "ClipPath" ? "clipPath" : name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  // The shared stand-in supplies the elements these hand-made ones leave out (SvgXml and others).
  // The global alias points react-native-svg at this stand-in, so a plain import here resolves back
  // to this mock and never settles; read the real stand-in instead.
  const stub = await vi.importActual<Record<string, unknown>>(
    "../../../../test-stubs/react-native-svg",
  );
  return { ...stub, ...components, default: components.Svg };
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
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key === "common.actions.close"
        ? "Close"
        : key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name]),
  }),
}));
