import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import {
  TaskPreparation,
  type EngineeringClient,
} from "@/features/knowledge-and-memory/project-context/task-preparation/index";
import type { ProjectMemoryClient } from "@/features/knowledge-and-memory/project-memory/persistence/index";
import type { Agent } from "@/stores/session-store";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type { Theme } from "@/styles/theme";
const fixture = vi.hoisted(() => ({ supported: true, allowed: true, width: 1280 }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        computer: {
          serverInfo: {
            features: { agentEngineering: fixture.supported },
            permissions: fixture.allowed ? ["daemon.manage"] : ["workspace.read"],
          },
        },
      },
    }),
}));
vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.width < 700,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme() {} },
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: object | ((value: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              (typeof styles === "function" ? styles(lightTheme) : styles)[key as keyof object],
          },
        ),
    },
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(lightTheme),
          ...uniProps?.(lightTheme),
        });
      },
  };
});
type Response = Awaited<ReturnType<EngineeringClient["agentEngineering"]>>;
const scope = { projectId: "project-a", workspaceId: "workspace-a", agentId: "agent-a" };
const agent = {
  id: scope.agentId,
  workspaceId: scope.workspaceId,
  cwd: "C:/approved-checkout",
} as Agent;
const plan = {
  id: "real-composition-plan",
  scope,
  objective: "Fix reconnect",
  mode: "suggested" as const,
  selected: [
    {
      id: "computer:react",
      kind: "skill" as const,
      title: "React conventions",
      revision: "skill-r1",
      scope: "computer",
      reason: "Matches objective terms",
      bytes: 400,
    },
  ],
  available: [],
  excluded: [],
  maxBytes: 24576,
  estimatedBytes: 550,
  createdAt: "2026-10-24T12:00:00.000Z",
};
let root: Root | null = null;
let container: HTMLDivElement | null = null;
beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});
function mount(
  client: ProjectMemoryClient & EngineeringClient,
  onUse: (selection: DesignContextSelection) => Promise<void>,
) {
  container = document.createElement("div");
  container.style.cssText = "box-sizing:border-box;max-width:680px;margin:auto;padding:16px";
  document.body.append(container);
  root = createRoot(container);
  const render = (
    nextAgent: Agent = agent,
    projectId = scope.projectId,
    active = true,
    view?: { cwd?: string; workspaceId?: string },
  ) =>
    act(() =>
      root!.render(
        <TaskPreparation
          serverId="computer"
          projectId={projectId}
          workspaceId={view?.workspaceId ?? nextAgent.workspaceId}
          agent={nextAgent}
          client={client}
          cwd={view?.cwd ?? nextAgent.cwd}
          active={active}
          onUse={onUse}
        />,
      ),
    );
  render();
  return render;
}
function clientWith(operation: EngineeringClient["agentEngineering"]) {
  return {
    agentEngineering: operation,
    listDirectory: vi.fn(async () => ({ entries: [] })),
  } as unknown as ProjectMemoryClient & EngineeringClient;
}
test("old hosts and missing management permission remain explicit without dispatch", async () => {
  fixture.width = 390;
  fixture.supported = false;
  fixture.allowed = true;
  await page.viewport(390, 900);
  const operation = vi.fn<EngineeringClient["agentEngineering"]>();
  const onUse = vi.fn(async (_selection: DesignContextSelection) => {});
  const render = mount(clientWith(operation), onUse);
  await expect
    .element(
      page.getByText("Task context is unavailable on this computer. Update Amble to use it.", {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(operation).not.toHaveBeenCalled();
  fixture.supported = true;
  fixture.allowed = false;
  render();
  await expect
    .element(
      page.getByText("Task context requires this computer’s management permission.", {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(operation).not.toHaveBeenCalled();
  expect(onUse).not.toHaveBeenCalled();
});
test.each([
  { name: "matching separators", nativeCwd: agent.cwd, uiCwd: agent.cwd },
  { name: "Windows separators", nativeCwd: "C:\\project", uiCwd: "C:/project" },
])(
  "real TaskPreparation with $name sends native scope and adds only unsent context",
  async ({ nativeCwd, uiCwd }) => {
    fixture.width = 1280;
    fixture.supported = true;
    fixture.allowed = true;
    await page.viewport(1280, 1000);
    const operation = vi.fn<EngineeringClient["agentEngineering"]>(async (request) => {
      if (request.input.action === "context.prepare") return { action: "context.prepare", plan };
      if (request.input.action === "context.use")
        return {
          action: "context.use",
          planId: plan.id,
          text: "Current selected task guidance",
          estimatedBytes: 400,
          selected: plan.selected,
        };
      throw new Error("Unexpected dispatch");
    });
    let draft = "Existing unsent draft";
    const onUse = vi.fn(async (selection: DesignContextSelection) => {
      draft += `\n${selection.text}`;
    });
    const render = mount(clientWith(operation), onUse);
    render({ ...agent, cwd: nativeCwd }, scope.projectId, true, { cwd: uiCwd });
    expect(operation).not.toHaveBeenCalled();
    await page
      .getByRole("textbox", { name: "Task context objective", exact: true })
      .fill("Fix reconnect");
    await page.getByRole("button", { name: "Suggest context", exact: true }).click();
    await expect.element(page.getByText("React conventions", { exact: true })).toBeVisible();
    expect(operation).toHaveBeenCalledWith({
      ...scope,
      cwd: nativeCwd,
      input: {
        action: "context.prepare",
        request: {
          objective: "Fix reconnect",
          selectedIds: [],
          excludedIds: [],
          mode: "suggested",
          maxBytes: 24576,
        },
      },
    });
    expect(draft).toBe("Existing unsent draft");
    await page.getByRole("button", { name: "Add plan to request", exact: true }).click();
    await vi.waitFor(() => expect(onUse).toHaveBeenCalledOnce());
    expect(operation).toHaveBeenLastCalledWith({
      ...scope,
      cwd: nativeCwd,
      input: { action: "context.use", planId: plan.id },
    });
    expect(draft).toBe("Existing unsent draft\nCurrent selected task guidance");
  },
);
test.each(["project", "hidden"] as const)(
  "a Windows %s switch suppresses a pending use reply",
  async (change) => {
    fixture.width = 390;
    fixture.supported = true;
    fixture.allowed = true;
    await page.viewport(390, 1200);
    let complete!: (value: Response) => void;
    const operation = vi.fn<EngineeringClient["agentEngineering"]>(async (request) => {
      if (request.input.action === "context.prepare") return { action: "context.prepare", plan };
      return new Promise<Response>((resolve) => {
        complete = resolve;
      });
    });
    const onUse = vi.fn(async (_selection: DesignContextSelection) => {});
    const render = mount(clientWith(operation), onUse);
    const selected = { ...agent, cwd: "C:\\project" };
    render(selected, scope.projectId, true, { cwd: "C:/project" });
    await page
      .getByRole("textbox", { name: "Task context objective", exact: true })
      .fill("Fix reconnect");
    await page.getByRole("button", { name: "Suggest context", exact: true }).click();
    await expect.element(page.getByText("React conventions", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Add plan to request", exact: true }).click();
    await vi.waitFor(() => expect(complete).toBeDefined());
    const nextAgent = {
      ...agent,
      id: "agent-b",
      workspaceId: "workspace-b",
      cwd: "C:\\second-approved-checkout",
    };
    if (change === "project")
      render(nextAgent, "project-b", true, { cwd: "C:/second-approved-checkout" });
    else render(selected, scope.projectId, false, { cwd: "C:/project" });
    await act(async () => {
      complete({
        action: "context.use",
        planId: plan.id,
        text: "Old project context",
        estimatedBytes: 100,
        selected: plan.selected,
      });
    });
    expect(onUse).not.toHaveBeenCalled();
    if (change === "project") {
      await expect
        .element(page.getByText("React conventions", { exact: true }))
        .not.toBeInTheDocument();
    }
    await expect
      .element(page.getByRole("textbox", { name: "Task context objective", exact: true }))
      .toHaveValue(change === "project" ? "" : "Fix reconnect");
  },
);

test.each([
  {
    name: "different directory",
    nativeCwd: "C:\\other",
    uiCwd: "C:/project",
    workspaceId: scope.workspaceId,
  },
  {
    name: "different workspace",
    nativeCwd: "C:\\project",
    uiCwd: "C:/project",
    workspaceId: "other-workspace",
  },
  { name: "empty paths", nativeCwd: "", uiCwd: "", workspaceId: scope.workspaceId },
  {
    name: "different path case",
    nativeCwd: "C:\\Project",
    uiCwd: "C:/project",
    workspaceId: scope.workspaceId,
  },
])(
  "TaskPreparation denies $name before preparing context",
  async ({ nativeCwd, uiCwd, workspaceId }) => {
    fixture.supported = true;
    fixture.allowed = true;
    const operation = vi.fn<EngineeringClient["agentEngineering"]>();
    const onUse = vi.fn(async (_selection: DesignContextSelection) => {});
    const render = mount(clientWith(operation), onUse);
    render({ ...agent, cwd: nativeCwd }, scope.projectId, true, { cwd: uiCwd, workspaceId });
    await expect
      .element(
        page.getByText("Select a conversation in this workspace to prepare its task context.", {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Task context objective", exact: true }))
      .not.toBeInTheDocument();
    expect(operation).not.toHaveBeenCalled();
    expect(onUse).not.toHaveBeenCalled();
  },
);
