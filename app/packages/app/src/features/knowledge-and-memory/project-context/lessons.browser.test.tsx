import React, { act, createElement, useCallback, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { AgentEngineeringResult } from "@getpaseo/protocol/agent-engineering";
import type { Agent } from "@/stores/session-store";
import type { StreamItem } from "@/types/stream";
import type { Theme } from "@/styles/theme";
import { collectMemoryCaptureSources } from "@/features/knowledge-and-memory/project-memory";
import { useContextLessons } from "./lessons";

const access = vi.hoisted(() => ({ supported: true, allowed: true }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        computer: {
          serverInfo: {
            features: { agentEngineering: access.supported },
            permissions: access.allowed ? ["daemon.manage"] : ["workspace.read"],
          },
        },
      },
    }),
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

type HookInput = Parameters<typeof useContextLessons>[0];
type HookState = ReturnType<typeof useContextLessons>;
type EngineeringOperation = NonNullable<NonNullable<HookInput["client"]>["agentEngineering"]>;
const agent = { id: "conversation", workspaceId: "workspace", cwd: "C:/selected" } as Agent;
const stamp = "2026-10-24T00:00:00.000Z";
function messages(): StreamItem[] {
  return [
    {
      kind: "user_message",
      id: "display-client-id",
      clientMessageId: "client-id",
      messageId: "canonical-user",
      text: "Preserve this committed correction",
      timestamp: new Date(stamp),
    },
    {
      kind: "assistant_message",
      id: "canonical-assistant",
      messageId: "canonical-assistant",
      text: "Earlier assistant segment",
      timestamp: new Date(stamp),
    },
    {
      kind: "assistant_message",
      id: "canonical-assistant:segment:later",
      messageId: "canonical-assistant",
      text: "Latest assistant segment",
      timestamp: new Date(stamp),
    },
    {
      kind: "user_message",
      id: "optimistic-client-id",
      clientMessageId: "optimistic-client-id",
      text: "Uncommitted message",
      timestamp: new Date(stamp),
    },
  ];
}
function evidence(id: string, conversationId = agent.id) {
  return {
    id,
    projectId: "project",
    conversationId,
    messageId: id,
    provider: "codex",
    revision: `host-revision-${id}`,
    sourceRevision: null,
    resultRevision: null,
    kind:
      id === "canonical-user" || id === "next-canonical"
        ? ("user-correction" as const)
        : ("assistant-message" as const),
  };
}
function hookInput(operation: EngineeringOperation): HookInput {
  return {
    serverId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    cwd: agent.cwd,
    agent,
    client: { agentEngineering: operation },
    active: true,
    sources: collectMemoryCaptureSources(messages(), agent.id, "codex"),
  };
}
let root: Root | null = null;
let container: HTMLDivElement | null = null;
let latest: HookState | null = null;
function Harness(props: HookInput) {
  const state = useContextLessons(props);
  const loadEvidence = state.loadEvidence;
  const load = useCallback(() => {
    void loadEvidence();
  }, [loadEvidence]);
  latest = state;
  return (
    <main>
      <button type="button" disabled={!state.canLoad} onClick={load}>
        Show lesson evidence
      </button>
      <output aria-label="Evidence load state">
        {state.loadingEvidence ? "Loading" : "Ready"}
      </output>
      {state.evidence.map((item) => (
        <p key={item.reference.id}>
          {item.label} | {item.reference.revision}
        </p>
      ))}
      {state.evidenceError ? <p role="alert">{state.evidenceError}</p> : null}
    </main>
  );
}
function mount(input: HookInput) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const render = (next: HookInput) => act(() => root!.render(<Harness {...next} />));
  render(input);
  return render;
}
beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
beforeEach(() => {
  access.supported = true;
  access.allowed = true;
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  latest = null;
});

test("Windows hook scope sends native cwd, deduplicates canonical IDs and maps host labels", async () => {
  const operation = vi.fn<EngineeringOperation>(async () => ({
    action: "project.evidence",
    evidence: [evidence("canonical-user"), evidence("canonical-assistant")],
  }));
  const input = hookInput(operation);
  input.agent = { ...agent, cwd: "C:\\project" };
  input.cwd = "C:/project";
  input.sources.push({
    id: "foreign-display",
    messageId: "foreign-message",
    role: "user",
    text: "Foreign conversation",
    timestamp: stamp,
    conversationId: "foreign",
    provider: "codex",
  });
  mount(input);
  expect(operation).not.toHaveBeenCalled();
  await page.getByRole("button", { name: "Show lesson evidence", exact: true }).click();
  await expect
    .element(
      page.getByText(
        `User message · Preserve this committed correction · ${stamp} | host-revision-canonical-user`,
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(
      page.getByText(
        `Assistant message · Latest assistant segment · ${stamp} | host-revision-canonical-assistant`,
        { exact: true },
      ),
    )
    .toBeVisible();
  expect(operation).toHaveBeenCalledExactlyOnceWith({
    projectId: "project",
    workspaceId: "workspace",
    agentId: agent.id,
    cwd: "C:\\project",
    input: {
      action: "project.evidence",
      conversationId: agent.id,
      messageIds: ["canonical-assistant", "canonical-user"],
    },
  });
  expect(latest!.evidence.map((item) => item.reference)).toEqual([
    evidence("canonical-user"),
    evidence("canonical-assistant"),
  ]);
});

test("Windows lesson model requests retain native scope and the existing unsaved draft", async () => {
  const operation = vi.fn<EngineeringOperation>(async () => ({
    action: "project.lessons",
    result: { type: "lessons", lessons: [], memoryEnabled: true },
  }));
  const input = hookInput(operation);
  input.agent = { ...agent, cwd: "C:\\project" };
  input.cwd = "C:/project";
  const render = mount(input);
  await act(async () => {
    latest!.model.edit({ title: "Keep this lesson draft", text: "Unsent correction" });
    await latest!.model.load();
  });
  expect(operation).toHaveBeenCalledExactlyOnceWith({
    projectId: "project",
    workspaceId: "workspace",
    agentId: agent.id,
    cwd: "C:\\project",
    input: { action: "project.lessons", request: { action: "list" } },
  });
  const model = latest!.model;
  render({ ...input, agent: { ...input.agent! } });
  expect(latest!.model).toBe(model);
  expect(model.getState()).toMatchObject({
    title: "Keep this lesson draft",
    text: "Unsent correction",
  });
});

test.each([
  { name: "other directory", cwd: "C:/other", workspaceId: "workspace", nativeCwd: "C:\\project" },
  {
    name: "other workspace",
    cwd: "C:/project",
    workspaceId: "other-workspace",
    nativeCwd: "C:\\project",
  },
  { name: "empty paths", cwd: "", workspaceId: "workspace", nativeCwd: "" },
  {
    name: "path case mismatch",
    cwd: "C:/Project",
    workspaceId: "workspace",
    nativeCwd: "C:\\project",
  },
])(
  "lesson evidence and model deny $name without dispatch",
  async ({ cwd, workspaceId, nativeCwd }) => {
    const operation = vi.fn<EngineeringOperation>();
    const input = hookInput(operation);
    input.agent = { ...agent, cwd: nativeCwd };
    input.cwd = cwd;
    input.workspaceId = workspaceId;
    mount(input);
    await expect
      .element(page.getByRole("button", { name: "Show lesson evidence", exact: true }))
      .toBeDisabled();
    await act(async () => {
      await latest!.loadEvidence();
      await latest!.model.load();
    });
    expect(operation).not.toHaveBeenCalled();
    expect(latest!.evidence).toEqual([]);
  },
);

test.each(["hidden", "directory", "workspace"] as const)(
  "a Windows evidence response retired by %s cannot populate or erase the lesson draft",
  async (change) => {
    let complete!: (result: AgentEngineeringResult) => void;
    const operation = vi.fn<EngineeringOperation>(
      async () =>
        new Promise<AgentEngineeringResult>((resolve) => {
          complete = resolve;
        }),
    );
    const input = hookInput(operation);
    input.agent = { ...agent, cwd: "C:\\project" };
    input.cwd = "C:/project";
    const render = mount(input);
    act(() => latest!.model.edit({ title: "Keep pending lesson draft" }));
    await page.getByRole("button", { name: "Show lesson evidence", exact: true }).click();
    await vi.waitFor(() => expect(operation).toHaveBeenCalledOnce());
    const next = { ...input };
    if (change === "hidden") next.active = false;
    else if (change === "directory") next.cwd = "C:/other";
    else next.workspaceId = "other-workspace";
    render(next);
    await act(async () => {
      complete({ action: "project.evidence", evidence: [evidence("canonical-user")] });
      await latest!.loadEvidence();
    });
    expect(operation).toHaveBeenCalledOnce();
    expect(latest!.evidence).toEqual([]);
    expect(latest!.loadingEvidence).toBe(false);
    expect(latest!.model.getState().title).toBe("Keep pending lesson draft");
  },
);

test("optimistic or foreign rows without an eligible canonical ID cannot dispatch even through the hook", async () => {
  const operation = vi.fn<EngineeringOperation>();
  const input = hookInput(operation);
  input.sources = collectMemoryCaptureSources([messages()[3]!], agent.id, "codex");
  input.sources.push({
    id: "foreign-display",
    messageId: "foreign-canonical",
    role: "user",
    text: "Foreign correction",
    timestamp: stamp,
    conversationId: "foreign",
    provider: "codex",
  });
  mount(input);
  await expect
    .element(page.getByRole("button", { name: "Show lesson evidence", exact: true }))
    .toBeDisabled();
  await act(async () => {
    await latest!.loadEvidence();
  });
  expect(operation).not.toHaveBeenCalled();
  expect(latest!.evidence).toEqual([]);
});

test("a late evidence response cannot populate a newly selected conversation", async () => {
  let complete!: (result: AgentEngineeringResult) => void;
  const operation = vi.fn<EngineeringOperation>(
    async () =>
      new Promise<AgentEngineeringResult>((resolve) => {
        complete = resolve;
      }),
  );
  const input = hookInput(operation);
  const render = mount(input);
  await page.getByRole("button", { name: "Show lesson evidence", exact: true }).click();
  await vi.waitFor(() => expect(operation).toHaveBeenCalledOnce());
  const nextAgent = { ...agent, id: "next-conversation" };
  const nextSources = collectMemoryCaptureSources(
    [
      {
        kind: "user_message",
        id: "next-display",
        messageId: "next-canonical",
        text: "Next correction",
        timestamp: new Date(stamp),
      },
    ],
    nextAgent.id,
    "codex",
  );
  render({ ...input, agent: nextAgent, sources: nextSources });
  await act(async () => {
    complete({ action: "project.evidence", evidence: [evidence("canonical-user")] });
  });
  expect(latest!.evidence).toEqual([]);
  expect(latest!.loadingEvidence).toBe(false);
  await expect
    .element(page.getByText(/Preserve this committed correction/))
    .not.toBeInTheDocument();
  operation.mockResolvedValueOnce({
    action: "project.evidence",
    evidence: [evidence("next-canonical", nextAgent.id)],
  });
  await page.getByRole("button", { name: "Show lesson evidence", exact: true }).click();
  await expect
    .element(
      page.getByText(`User message · Next correction · ${stamp} | host-revision-next-canonical`, {
        exact: true,
      }),
    )
    .toBeVisible();
  expect(operation).toHaveBeenLastCalledWith({
    projectId: "project",
    workspaceId: "workspace",
    agentId: nextAgent.id,
    cwd: agent.cwd,
    input: {
      action: "project.evidence",
      conversationId: nextAgent.id,
      messageIds: ["next-canonical"],
    },
  });
});

test.each(["older host", "denied", "hidden"] as const)(
  "%s cannot start lesson evidence reads",
  async (reason) => {
    const operation = vi.fn<EngineeringOperation>();
    const input = hookInput(operation);
    if (reason === "older host") access.supported = false;
    if (reason === "denied") access.allowed = false;
    if (reason === "hidden") input.active = false;
    mount(input);
    await act(async () => {
      await latest!.loadEvidence();
    });
    expect(operation).not.toHaveBeenCalled();
  },
);
