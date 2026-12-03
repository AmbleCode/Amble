import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ScrollView, View, Text } from "react-native";
import { SheetAwareTextInput as TextInput } from "@/components/ui/text-input/sheet-aware";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { TeamsView } from "../../../../../../extensions/amble-teams/client/view";
import { clearAllDrafts } from "../../../../../../extensions/amble-teams/client/drafts";
import { boardSchema, type Board } from "../../../../../../extensions/amble-teams/shared/actions";
import { darkTheme, lightTheme } from "@/styles/theme";
import { toPluginTheme } from "@/plugins/theme";

const fixture = vi.hoisted(() => ({
  read: vi.fn(),
  change: vi.fn(),
  agents: vi.fn(),
  open: vi.fn(),
  toast: vi.fn(),
}));
const host = { id: "test-host", label: "Test computer" };
const navigation = { openAgent: fixture.open, openWorkspace: () => {} };
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("@lyre/plugin/client", () => ({
  useRpc: (contract: { name: string }) =>
    contract.name === "teams.read" ? fixture.read : fixture.change,
  usePaseo: () => ({ agents: { list: fixture.agents } }),
}));
// The real plugin's views and RN-web inputs render here. Host-owned sheet/toast
// plumbing is injected, as it is by the plugin evaluator; native sheet acceptance
// remains a host release check. Domain behavior is covered by the real daemon suite.
vi.mock("@lyre/plugin/client/react-native", () => {
  const Modal = Object.assign(
    ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
      open ? (
        <View accessibilityRole="none">
          <Text>{title}</Text>
          {children}
        </View>
      ) : null,
    { Content: ({ children }: { children: React.ReactNode }) => <View>{children}</View> },
  );
  return {
    ScrollView,
    TextInput,
    Modal,
    Icon: () => null,
    useToast: () => ({ show: fixture.toast, error: () => {} }),
  };
});

function representativeBoard(): Board {
  return boardSchema.parse({
    revision: 1,
    workspaceId: "ws-1",
    projectId: "project-1",
    name: "Navigation team",
    paused: false,
    maxWorkers: 2,
    members: [
      {
        id: "member-1",
        name: "Coordinator",
        role: "Plan and review",
        agentId: "agent-1",
        parentId: null,
      },
      {
        id: "member-2",
        name: "Interface specialist with a long descriptive name",
        role: "Compact layouts and accessible navigation",
        agentId: "agent-2",
        parentId: "member-1",
      },
    ],
    tasks: [
      {
        id: "task-1",
        title: "Keep the selected workspace visible",
        description: "Preserve the person's place when they return from the app preview.",
        memberId: "member-1",
        dependencies: [],
        criteria: [
          {
            id: "check-1",
            text: "Draft survives switching views",
            status: "not-checked",
            evidence: "",
          },
        ],
        status: "planned",
        attempt: 0,
        agentId: null,
        delivery: "none",
        question: "Should the workspace name stay visible on phones?",
        answer: "",
        result: "",
        error: "",
      },
      {
        id: "task-2",
        title: "Review compact navigation",
        description: "Check the settled layout at narrow widths.",
        memberId: "member-2",
        dependencies: [],
        criteria: [
          {
            id: "check-2",
            text: "All actions remain reachable",
            status: "not-checked",
            evidence: "",
          },
        ],
        status: "review",
        attempt: 1,
        agentId: "agent-2",
        delivery: "observed",
        question: "",
        answer: "",
        result: "The conversation reported its result. Review evidence before acceptance.",
        error: "",
      },
    ],
  });
}

test.each([
  { width: 1280, mode: "dark" },
  { width: 390, mode: "dark" },
  { width: 320, mode: "light" },
])("Teams renders and preserves scoped drafts at $width/$mode", async ({ width, mode }) => {
  clearAllDrafts();
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  document.body.style.margin = "0";
  let board = representativeBoard();
  fixture.read.mockImplementation(async () => structuredClone(board));
  fixture.change.mockImplementation(
    async (input: {
      workspaceId: string;
      revision: number;
      command: {
        kind: string;
        taskId?: string;
        answer?: string;
        name?: string;
        paused?: boolean;
        maxWorkers?: number;
      };
    }) => {
      expect(input.workspaceId).toBe("ws-1");
      expect(input.revision).toBe(board.revision);
      if (input.command.kind === "answer") board.tasks[0].answer = input.command.answer!;
      if (input.command.kind === "configure")
        Object.assign(board, {
          name: input.command.name,
          paused: input.command.paused,
          maxWorkers: input.command.maxWorkers,
        });
      board.revision++;
      return structuredClone(board);
    },
  );
  fixture.agents.mockResolvedValue({
    entries: board.members.map((member) => ({
      agent: {
        id: member.agentId,
        title: member.name,
        provider: "claude",
        status: "idle",
        workspaceId: "ws-1",
        archivedAt: null,
      },
    })),
  });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  const container = document.createElement("div");
  Object.assign(container.style, {
    width: `${width}px`,
    height: "900px",
    fontSize: "14px",
    display: "flex",
    overflow: "hidden",
  });
  document.body.append(container);
  const root = createRoot(container);
  let surfaceKey = "team";
  const render = () =>
    root.render(
      <QueryClientProvider client={cache}>
        <TeamsView
          key={surfaceKey}
          theme={toPluginTheme(mode === "dark" ? darkTheme : lightTheme)}
          compact={width < 760}
          host={host}
          workspaceId="ws-1"
          workspaceLabel="Navigation app"
          navigation={navigation}
        />
      </QueryClientProvider>,
    );
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  try {
    await act(async () => render());
    await expect
      .element(page.getByRole("button", { name: /^Keep the selected workspace visible\./ }))
      .toBeVisible();
    await page.getByRole("button", { name: /^Keep the selected workspace visible\./ }).click();
    await page
      .getByRole("textbox", { name: "Your answer", exact: true })
      .fill("Keep it visible when width permits.");
    await page.screenshot({
      path: `../../../../.vitest-screenshots/amble-teams-concept-implemented-${mode}-${width}.png`,
      element: container,
    });
    await tab("Settings").click();
    await page.getByRole("textbox", { name: "Team name", exact: true }).fill("Unsaved team name");
    await tab("Team").click();
    await tab("Map").click();
    await expect
      .element(page.getByText("Interface specialist with a long descriptive name", { exact: true }))
      .toBeVisible();
    expect(
      page
        .getByText("Interface specialist with a long descriptive name", { exact: true })
        .element()
        .getBoundingClientRect().width,
    ).toBeGreaterThan(0);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/amble-teams-map-${mode}-${width}.png`,
      element: container,
    });
    await tab("Tasks").click();
    await expect
      .element(page.getByRole("textbox", { name: "Your answer", exact: true }))
      .toHaveValue("Keep it visible when width permits.");
    await page.getByRole("button", { name: "Save answer", exact: true }).click();
    await expect.poll(() => fixture.change.mock.calls.length).toBe(1);
    expect(fixture.change.mock.calls[0][0].command).toEqual({
      kind: "answer",
      taskId: "task-1",
      answer: "Keep it visible when width permits.",
    });
    await tab("Settings").click();
    await expect
      .element(page.getByRole("textbox", { name: "Team name", exact: true }))
      .toHaveValue("Unsaved team name");
    let finishSave!: (value: Board) => void;
    fixture.change.mockImplementationOnce(
      () =>
        new Promise<Board>((resolve) => {
          finishSave = resolve;
        }),
    );
    await page.getByRole("button", { name: "Save settings", exact: true }).click();
    await expect.poll(() => fixture.change.mock.calls.length).toBe(2);
    await page.getByRole("textbox", { name: "Team name", exact: true }).fill("Edited while saving");
    board = { ...board, name: "Unsaved team name", revision: board.revision + 1 };
    finishSave(structuredClone(board));
    await expect
      .poll(
        () => cache.getQueryData<Board>(["amble-teams", "board", "test-host", "ws-1"])?.revision,
      )
      .toBe(board.revision);
    await expect
      .element(page.getByRole("textbox", { name: "Team name", exact: true }))
      .toHaveValue("Edited while saving");
    await tab("Team").click();
    await tab("Settings").click();
    await expect
      .element(page.getByRole("textbox", { name: "Team name", exact: true }))
      .toHaveValue("Edited while saving");
    await page.screenshot({
      path: `../../../../.vitest-screenshots/amble-teams-settings-${mode}-${width}.png`,
      element: container,
    });
    await tab("Tasks").click();
    expect(container.scrollWidth).toBeLessThanOrEqual(width);
    expect(container.firstElementChild!.getBoundingClientRect().width).toBe(width);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/amble-teams-task-${mode}-${width}.png`,
      element: container,
    });
    expect(fixture.open).not.toHaveBeenCalled();
    fixture.change.mockImplementationOnce(async () => {
      Object.assign(board.tasks[0], {
        status: "unknown",
        delivery: "unknown",
        attempt: 1,
        agentId: "agent-1",
      });
      board.revision++;
      return structuredClone(board);
    });
    await page.getByRole("button", { name: "Start task", exact: true }).click();
    await expect
      .poll(() =>
        fixture.toast.mock.calls.some(
          ([message, options]) =>
            message === "Submission uncertain. Inspect the conversation before retrying." &&
            options.variant === "warning",
        ),
      )
      .toBe(true);
    expect(fixture.toast.mock.calls.some(([message]) => message === "Assignment submitted")).toBe(
      false,
    );
    cache.setQueryData(["amble-teams", "board", "test-host", "ws-1"], {
      ...board,
      tasks: [],
      members: [],
    });
    await expect
      .element(page.getByText("Create a task to give your team an assignment", { exact: true }))
      .toBeVisible();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/amble-teams-empty-${mode}-${width}.png`,
      element: container,
    });
    fixture.read.mockRejectedValue(
      new Error("TEAMS_HOST_UNSUPPORTED: Teams storage is unavailable"),
    );
    cache.removeQueries({ queryKey: ["amble-teams", "board", "test-host", "ws-1"], exact: true });
    surfaceKey = "unavailable";
    await act(async () => render());
    await expect
      .element(page.getByText("Teams is unavailable on this computer", { exact: true }))
      .toBeVisible();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/amble-teams-error-${mode}-${width}.png`,
      element: container,
    });
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    container.remove();
    clearAllDrafts();
  }
});
