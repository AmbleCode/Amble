import { withComposerTestDouble } from "../testing/composer-test-double";
import React, { act, useState } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ProjectBoard, type ProjectBoardProps } from "./index";
import { ProjectSidebar } from "../project-room/settings-sidebar";
import { emptyDotsData, readDotsData, type DotsData } from "../model";
import type { DotsWorkspaceActions } from "../dot-home";
import { darkTheme as capturedDarkTheme, lightTheme as capturedLightTheme } from "@/styles/theme";

const appearance = vi.hoisted(() => ({ mode: "light" }));
vi.mock("react-i18next", async (importOriginal) => {
  const t = (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? name));
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = ["Svg", "Path", "Circle", "G", "Line", "Rect", "Polyline", "Polygon"].map(
    (name) => {
      const tag = name.toLowerCase();
      const Component = ({
        children,
        testID,
        ...props
      }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
        react.createElement(tag, { ...props, "data-testid": testID }, children);
      return [name, Component];
    },
  );
  const components = Object.fromEntries(entries);
  // The shared stand-in supplies the elements these hand-made ones leave out (SvgXml and others).
  // The global alias points react-native-svg at this stand-in, so a plain import here resolves back
  // to this mock and never settles; read the real stand-in instead.
  const stub = await vi.importActual<Record<string, unknown>>(
    "../../../../../test-stubs/react-native-svg-elements",
  );
  return { ...stub, ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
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

function fixture() {
  return readDotsData({
    ...emptyDotsData(),
    spaces: [{ id: "space", name: "Release research", description: "" }],
    dots: [
      {
        id: "writer",
        name: "Writer",
        instructions: "Keep instructions",
        spaceId: null,
        authorizedSpaceIds: ["space"],
      },
      {
        id: "researcher",
        name: "Researcher",
        instructions: "Cite sources",
        spaceId: null,
        authorizedSpaceIds: [],
      },
    ],
    projects: [{ id: "project", name: "Release notes", spaceId: "space", dotIds: [] }],
    selectedProjectId: "project",
    tasks: { writer: "Draft a release announcement using the reviewed sources" },
    chats: [
      {
        draftId: "draft",
        dotId: "writer",
        pageId: null,
        title: "Prepare announcement",
        createdAt: 1,
        serverId: "host",
        workspaceId: "workspace",
        agentId: "agent",
      },
    ],
  });
}

const emptyChats = <div />;

function noop() {
  return undefined;
}

function deferredActions(
  change: DotsWorkspaceActions["change"],
  confirm: DotsWorkspaceActions["confirm"],
): DotsWorkspaceActions {
  return withComposerTestDouble({ change, createId: () => "new", confirm, prepareChat: noop });
}

function mount(
  data: DotsData,
  {
    actions: actionOverrides = {},
    props: propOverrides = {},
  }: {
    actions?: Partial<DotsWorkspaceActions>;
    props?: Partial<
      Pick<ProjectBoardProps, "selectDot" | "editDot" | "selectSpace" | "openProject">
    >;
  } = {},
) {
  let current = data;
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  function Fixture() {
    const [snapshot, setSnapshot] = useState(current);
    const [actions] = useState<DotsWorkspaceActions>(() =>
      withComposerTestDouble({
        change: (update) => {
          current = readDotsData(update(current));
          setSnapshot(current);
          return true;
        },
        createId: () => "created-project",
        confirm: async () => false,
        prepareChat: noop,
        ...actionOverrides,
      }),
    );
    return (
      <ProjectBoard
        data={snapshot}
        actions={actions}
        active
        selectDot={noop}
        selectSpace={noop}
        editDot={noop}
        {...propOverrides}
      />
    );
  }
  return {
    root,
    container,
    render: () => act(async () => renderSettled(root, <Fixture />)),
    get data() {
      return current;
    },
  };
}

test.each([
  [1440, "light"],
  [390, "dark"],
] as const)(
  "Projects list as group chats that open the shared Space at %ipx %s",
  async (width, mode) => {
    appearance.mode = mode;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1100);
    const openProject = vi.fn();
    const board = mount(fixture(), { props: { openProject } });
    board.container.style.backgroundColor =
      mode === "dark" ? capturedDarkTheme.colors.background : capturedLightTheme.colors.background;
    try {
      await board.render();
      await expect.element(page.getByText("Projects", { exact: true })).toBeVisible();
      await expect.element(page.getByText("Release notes", { exact: true })).toBeVisible();
      await expect.element(page.getByText("No bots assigned", { exact: true })).toBeVisible();
      await expect.element(page.getByText("0 bots", { exact: true })).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "New project", exact: true }))
        .toBeVisible();
      await page
        .getByRole("button", { name: "Open project room: Release notes", exact: true })
        .click();
      expect(openProject).toHaveBeenCalledWith("space");
      expect(board.data.selectedProjectId).toBe("project");
      await page.screenshot({
        path: `../../../../../../../../output/bot-tasks-redesign-20261107/projects-${width}-${mode}.png`,
      });
    } finally {
      await act(async () => board.root.unmount());
      board.container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test("Project settings keep assignments, Spaces, drafts and removal after the room action", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 1100);
  const data = fixture();
  const initial = data;
  const confirm = vi.fn(async () => false);
  const selectDot = vi.fn();
  const selectSpace = vi.fn();
  const editDot = vi.fn();
  const tasks = vi.fn();
  const projectTasks = vi.fn(() => null);
  const openChat = vi.fn();
  const board = mount(data, {
    actions: {
      confirm,
      responsibilities: tasks,
      renderProjectTasks: projectTasks,
      openChat,
    },
    props: { selectDot, selectSpace, editDot },
  });
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  try {
    await board.render();
    await click("Project settings: Release notes");
    await expect
      .element(page.getByRole("textbox", { name: "Bots project name", exact: true }))
      .toBeVisible();
    await expect.element(page.getByText("Org chart", { exact: true })).toBeVisible();
    await expect.element(page.getByTestId("bot-project-org-coordinator")).toBeVisible();
    await click("Add bots");
    const search = page.getByRole("textbox", { name: "Search bots" });
    await search.fill("researcher");
    await expect.element(page.getByTestId("bot-project-picker-bot-researcher")).toBeVisible();
    await expect.element(page.getByTestId("bot-project-picker-bot-writer")).not.toBeInTheDocument();
    await click("Clear search");
    await expect.element(search).toHaveValue("");
    await expect.element(page.getByTestId("bot-project-picker-bot-writer")).toBeVisible();
    await expect.element(page.getByText("Keep instructions", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: "Writer", exact: true }).click();
    await page.getByRole("checkbox", { name: "Researcher", exact: true }).click();
    await click("Done");
    await expect.element(page.getByTestId("bot-project-org-bot-writer")).toBeVisible();
    await click("Bot actions: Writer");
    await page.getByRole("menuitem", { name: "Edit Writer role", exact: true }).click();
    expect(editDot).toHaveBeenCalledWith("writer");
    expect(board.data.projects?.[0].dotIds).toEqual(["writer", "researcher"]);
    expect(board.data.dots).toEqual(initial.dots);
    expect(board.data.tasks).toEqual(initial.tasks);
    await expect.element(page.getByText("2 bots", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Prepare announcement", { exact: true })).toBeVisible();
    expect(board.container.textContent).not.toContain("Drafts and conversations");
    await expect
      .element(
        page.getByText("Unsent draft: Draft a release announcement using the reviewed sources", {
          exact: true,
        }),
      )
      .toBeVisible();
    await click("Bot actions: Writer");
    await page.getByRole("menuitem", { name: "Use project Space", exact: true }).click();
    expect(board.data.dots[0]).toMatchObject({ spaceId: "space", authorizedSpaceIds: ["space"] });
    expect(board.data.dots[1]).toMatchObject({ spaceId: null, authorizedSpaceIds: [] });
    await click("Bot actions: Researcher");
    await page.getByRole("menuitem", { name: "Review Space access", exact: true }).click();
    expect(editDot).toHaveBeenCalledWith("researcher", "spaces");
    await click("Bot actions: Writer");
    await page.getByRole("menuitem", { name: "View tasks", exact: true }).click();
    expect(tasks).toHaveBeenCalledWith("writer", "draft");
    expect(projectTasks).toHaveBeenLastCalledWith(board.data.projects?.[0], true);
    await click("Bot actions: Writer");
    await page.getByRole("menuitem", { name: "Open bot", exact: true }).click();
    expect(selectDot).toHaveBeenCalledWith("writer");
    await click("Bot actions: Writer");
    await page.getByRole("menuitem", { name: "Open conversation", exact: true }).click();
    expect(openChat).toHaveBeenCalledWith(board.data.chats[0]);
    await page
      .getByRole("textbox", { name: "Bots project name", exact: true })
      .fill("Release plan and research");
    expect(board.data.projects?.[0].name).toBe("Release plan and research");
    // Browser fixture with synthetic data; separate from an installed-host acceptance capture.
    await page.screenshot({
      path: "../../../../../../../../output/bot-tasks-redesign-20261107/project-settings-1440-light.png",
    });
    await click("Open project Space");
    expect(selectSpace).toHaveBeenCalledWith("space");
    await click("Project settings: Release plan and research");
    await click("Remove project");
    expect(board.data.projects).toHaveLength(1);
    confirm.mockResolvedValueOnce(true);
    await click("Remove project");
    await expect.element(page.getByText("No Bots projects yet", { exact: true })).toBeVisible();
    expect(board.data.projects).toEqual([]);
    expect(board.data.tasks).toEqual(initial.tasks);
    expect(board.data.chats).toEqual(initial.chats);
    // A new project makes its own Space, so it asks first; this person says yes.
    confirm.mockResolvedValueOnce(true);
    await click("New project");
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Create project?", destructive: false }),
    );
    expect(board.data.projects?.[0]).toMatchObject({
      id: "created-project",
      dotIds: [],
      spaceId: "created-project",
    });
    expect(board.data.spaces.find((space) => space.id === "created-project")).toMatchObject({
      name: "New project",
    });
    expect(board.data.selectedProjectId).toBe("created-project");
    await expect
      .element(page.getByRole("button", { name: "Open project Space", exact: true }))
      .toBeVisible();
  } finally {
    await act(async () => board.root.unmount());
    board.container.remove();
    vi.unstubAllGlobals();
  }
});

test("opening a project without a Space leads to its settings instead of doing nothing", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 1100);
  const data = readDotsData({
    ...fixture(),
    projects: [{ id: "project", name: "Release notes", spaceId: null, dotIds: [] }],
  });
  const change = vi.fn(() => true);
  const openProject = vi.fn();
  const selectSpace = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      renderSettled(
        root,
        <ProjectBoard
          data={data}
          actions={deferredActions(change, async () => false)}
          active
          selectDot={noop}
          editDot={noop}
          selectSpace={selectSpace}
          openProject={openProject}
        />,
      ),
    );
    await page.getByRole("button", { name: "Set up project: Release notes", exact: true }).click();
    expect(openProject).not.toHaveBeenCalled();
    expect(selectSpace).not.toHaveBeenCalled();
    await expect.element(page.getByText("Choose a project Space", { exact: true })).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("hiding a project while removal confirmation is pending leaves its data intact", async () => {
  appearance.mode = "light";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1440, 1100);
  let data = fixture();
  let resolve!: (value: boolean) => void;
  const confirm = vi.fn(
    () =>
      new Promise<boolean>((done) => {
        resolve = done;
      }),
  );
  const change = vi.fn((update: (current: DotsData) => DotsData) => {
    data = readDotsData(update(data));
    return true;
  });
  const actions = deferredActions(change, confirm);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const board = (active: boolean) => (
    <ProjectBoard
      data={data}
      actions={actions}
      active={active}
      selectDot={noop}
      editDot={noop}
      selectSpace={noop}
    />
  );
  try {
    await act(async () => renderSettled(root, board(true)));
    await page
      .getByRole("button", { name: "Project settings: Release notes", exact: true })
      .click();
    await page.getByRole("button", { name: "Remove project", exact: true }).click();
    await act(async () => renderSettled(root, board(false)));
    await act(async () => resolve(true));
    expect(change).not.toHaveBeenCalled();
    expect(data.projects).toHaveLength(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

// Use the same settled presentation as the shared menu browser suite.
function renderSettled(root: Root, node: React.ReactNode) {
  root.render(
    <>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      {node}
    </>,
  );
}

test("The project sidebar puts Coordinator after the name and Space and removal last", async () => {
  appearance.mode = "dark";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(420, 1100);
  const data = fixture();
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  container.style.backgroundColor = capturedDarkTheme.colors.background;
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const actions = withComposerTestDouble({
    change: () => true,
    createId: () => "new",
    confirm: async () => false,
    prepareChat: noop,
  });
  const board = { actions, active: true, selectDot: noop, selectSpace: noop, editDot: noop };
  try {
    await act(async () =>
      renderSettled(
        root,
        <ProjectSidebar
          data={data}
          project={data.projects![0]}
          board={board}
          chats={emptyChats}
          close={noop}
        />,
      ),
    );
    await expect.element(page.getByText("Coordinator", { exact: true })).toBeVisible();
    const order = [
      page.getByRole("textbox", { name: "Bots project name", exact: true }),
      page.getByText("Coordinator", { exact: true }),
      page.getByTestId("bot-project-chats"),
      page.getByRole("button", { name: "Remove project", exact: true }),
    ].map((locator) => locator.element());
    for (let index = 1; index < order.length; index += 1) {
      expect(order[index - 1].compareDocumentPosition(order[index])).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }
    await page.screenshot({
      path: "../../../../../../../../output/coordinator-order/project-sidebar.png",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
