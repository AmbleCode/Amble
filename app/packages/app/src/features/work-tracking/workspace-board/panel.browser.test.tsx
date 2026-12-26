import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import {
  workspaceBoardDefaultColumns,
  type WorkspaceBoardAction,
  type WorkspaceBoardRequest,
  type WorkspaceBoardResult,
  type WorkspaceBoardSnapshot,
} from "@getpaseo/protocol/workspace-board";
import { WorkspaceBoardPanel, type WorkspaceBoardWorkspace } from "./panel";
import { createWorkspaceBoardModel } from "./model";

const appearance = vi.hoisted(() => ({ mode: "light" }));
// Restore the installed compact presenter; the global native-only alias renders null.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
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
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

const noop = () => undefined;
const fixtureRootStyle = { flex: 1 };
function BrowserBoard(props: React.ComponentProps<typeof WorkspaceBoardPanel>) {
  return (
    <GestureHandlerRootView style={fixtureRootStyle}>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      <BottomSheetModalProvider>
        <WorkspaceBoardPanel {...props} />
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

const workspaces: WorkspaceBoardWorkspace[] = [
  { id: "alpha", name: "alpha", title: "Alpha workspace", projectId: "project" },
  { id: "beta", name: "beta", title: "Beta workspace", projectId: "project" },
];

function makeSnapshot(
  revision: string,
  overrides: Partial<WorkspaceBoardSnapshot> = {},
): WorkspaceBoardSnapshot {
  return {
    version: 1,
    projectId: "project",
    revision,
    columns: workspaceBoardDefaultColumns(),
    cards: [],
    updatedAt: "2026-10-20T12:00:00.000Z",
    ...overrides,
  };
}

function fixture(overrides: Partial<WorkspaceBoardSnapshot> = {}) {
  let snapshot = makeSnapshot("revision-1", {
    cards: [
      {
        workspaceId: "alpha",
        columnId: "todo",
        rank: 0,
        progressComment: "",
        updatedAt: "2026-10-20T12:00:00.000Z",
      },
    ],
    ...overrides,
  });
  let sequence = 0;
  const request = vi.fn(async (input: WorkspaceBoardRequest): Promise<WorkspaceBoardResult> => {
    const action: WorkspaceBoardAction = input.action;
    if (action.op === "snapshot") return { kind: "snapshot", snapshot };
    if (action.op === "createLocalTask") {
      snapshot = {
        ...snapshot,
        revision: `revision-${++sequence}`,
        localTasks: [
          ...(snapshot.localTasks ?? []),
          {
            id: `task-${sequence}`,
            title: action.title,
            description: action.description ?? "",
            columnId: action.columnId,
            rank: snapshot.localTasks?.length ?? 0,
            workspaceId: null,
            createdAt: "2026-10-24T12:00:00Z",
            updatedAt: "2026-10-24T12:00:00Z",
          },
        ],
      };
      return { kind: "updated", snapshot, reassigned: 0 };
    }
    if (action.op === "addColumn") {
      snapshot = {
        ...snapshot,
        revision: `revision-${++sequence}`,
        columns: [
          ...snapshot.columns,
          {
            id: `custom-${sequence}`,
            name: action.name,
            color: "amber",
          },
        ],
      };
      return { kind: "updated", snapshot, reassigned: 0 };
    }
    if (action.op === "renameColumn") {
      snapshot = {
        ...snapshot,
        revision: `revision-${++sequence}`,
        columns: snapshot.columns.map((column) =>
          column.id === action.columnId ? { ...column, name: action.name } : column,
        ),
      };
      return { kind: "updated", snapshot, reassigned: 0 };
    }
    if (action.op === "setCard") {
      const cards =
        action.columnId === null
          ? snapshot.cards.filter((card) => card.workspaceId !== action.workspaceId)
          : [
              ...snapshot.cards.filter((card) => card.workspaceId !== action.workspaceId),
              {
                workspaceId: action.workspaceId,
                columnId: action.columnId,
                rank: action.rank ?? 0,
                progressComment: action.progressComment ?? "",
                updatedAt: "2026-10-20T12:00:00.000Z",
              },
            ];
      snapshot = { ...snapshot, revision: `revision-${++sequence}`, cards };
      return { kind: "updated", snapshot, reassigned: 0 };
    }
    return { kind: "updated", snapshot, reassigned: 0 };
  });
  const model = createWorkspaceBoardModel({
    request,
    supports: () => true,
    supportsLocalTasks: () => overrides.localTasksAvailable === true,
    newRequestId: () => `request-${++sequence}`,
  });
  return { model, request };
}

it("catalog Add intent focuses the retained status draft without creating a column", async () => {
  const f = fixture();
  await f.model.load("project");
  f.model.setColumnDraft("__new__", "Keep this column draft");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const props = {
    model: f.model,
    computerName: "Computer",
    projectName: "Project",
    workspaces,
    onOpenWorkspace: noop,
  };
  try {
    await act(async () => root.render(<BrowserBoard {...props} />));
    const editor = container.querySelector(
      '[data-testid="workspace-board-new-status"]',
    ) as HTMLInputElement;
    expect(editor.value).toBe("Keep this column draft");
    const requests = f.request.mock.calls.length;
    await act(async () => root.render(<BrowserBoard {...props} addColumnIntent={1} />));
    await vi.waitFor(() => expect(document.activeElement).toBe(editor));
    expect(editor.value).toBe("Keep this column draft");
    expect(f.request).toHaveBeenCalledTimes(requests);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    f.model.close();
  }
});

it("operates the board with keyboard/touch controls, retains a draft and opens the workspace route", async () => {
  await page.viewport(1180, 900);
  const f = fixture();
  await f.model.load("project");
  const opened = vi.fn();
  const container = document.createElement("div");
  container.style.width = "1180px";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <BrowserBoard
          model={f.model}
          computerName="Development computer"
          projectName="Project"
          workspaces={workspaces}
          onOpenWorkspace={opened}
        />,
      ),
    );
    await expect.element(page.getByText("Alpha workspace", { exact: true })).toBeVisible();
    await expect.element(page.getByText("Beta workspace", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Open Alpha workspace", exact: true }).click();
    expect(opened).toHaveBeenCalledWith("alpha");

    await page
      .getByRole("button", { name: "Edit progress note for Alpha workspace", exact: true })
      .click();
    const note = page.getByRole("textbox", {
      name: "Progress note for Alpha workspace",
      exact: true,
    });
    await note.fill("Draft note retained");
    await page.getByRole("button", { name: "Save note", exact: true }).click();
    await expect
      .poll(() =>
        f.request.mock.calls.some(
          ([request]) =>
            request.action.op === "setCard" &&
            request.action.progressComment === "Draft note retained",
        ),
      )
      .toBe(true);

    await page.getByRole("button", { name: "Rename Todo", exact: true }).click();
    await page.getByRole("textbox", { name: "Todo name", exact: true }).fill("Backlog");
    await page.getByRole("button", { name: "Save status", exact: true }).click();
    // "Backlog" is legitimately both the lane heading and the card's selected
    // status. Assert the renamed lane through its own accessible controls instead
    // of matching ambiguous page text.
    await expect
      .element(page.getByRole("button", { name: "Rename Backlog", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Delete Backlog", exact: true }))
      .toBeVisible();

    await page.getByRole("textbox", { name: "New status name", exact: true }).fill("Blocked");
    await page.getByRole("button", { name: "Add status", exact: true }).click();
    await expect.element(page.getByText("Blocked", { exact: true })).toBeVisible();

    await page.screenshot({
      element: container,
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    f.model.close();
  }
});

it("keeps the compact board readable and its move controls reachable", async () => {
  await page.viewport(390, 900);
  appearance.mode = "dark";
  const f = fixture();
  await f.model.load("project");
  const container = document.createElement("div");
  container.style.width = "390px";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <BrowserBoard
          model={f.model}
          computerName="Phone computer"
          projectName="Project"
          workspaces={workspaces}
          onOpenWorkspace={noop}
        />,
      ),
    );
    await expect.element(page.getByText("Alpha workspace", { exact: true })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Move Alpha workspace down", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Move Todo left", exact: true }))
      .toBeDisabled();
    expect(container.scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({
      element: container,
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    f.model.close();
  }
});

it("adds a host-backed local task before any workspace and preserves a closed draft", async () => {
  await page.viewport(1280, 1000);
  appearance.mode = "light";
  const f = fixture({ localTasksAvailable: true, localTasks: [], cards: [] });
  await f.model.load("project");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const props = {
    model: f.model,
    computerName: "Development computer",
    projectName: "Studio app",
    workspaces: [],
    onOpenWorkspace: noop,
  };
  try {
    await act(async () => root.render(<BrowserBoard {...props} />));
    await page.getByRole("button", { name: "New task", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Task title", exact: true })
      .fill("Plan before creating a workspace");
    await page
      .getByRole("textbox", { name: "Task description", exact: true })
      .fill("Local task with no account or connected tracker.");
    expect(
      container.querySelector('[data-testid="workspace-board-count-unassigned"]')?.textContent,
    ).toBe("0");
    await page
      .getByTestId("workspace-task-composer")
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await page.getByRole("button", { name: "New task", exact: true }).click();
    await expect
      .element(page.getByRole("textbox", { name: "Task title", exact: true }))
      .toHaveValue("Plan before creating a workspace");
    await page
      .getByTestId("workspace-task-composer")
      .getByRole("button", { name: "Add task", exact: true })
      .click();
    await expect
      .element(page.getByText("Plan before creating a workspace", { exact: true }))
      .toBeVisible();
    expect(
      f.request.mock.calls.filter(([request]) => request.action.op === "createLocalTask"),
    ).toHaveLength(1);
    expect(
      container.querySelector('[data-testid="workspace-board-count-unassigned"]')?.textContent,
    ).toBe("1");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    f.model.close();
  }
});
