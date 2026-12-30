/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceContextTools, type WorkspaceContextToolsInput } from "./workspace-tools";
import { useWorkspaceConversation } from "@/features/agent-session/agent-app-actions/workspace/conversation-context";
import type { ProjectContextSheetProps } from "./sheet";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type { StreamItem } from "@/types/stream";

interface SessionFixture {
  serverInfo: { hostname: string; permissions?: string[] };
  agents: Map<string, { workspaceId?: string; cwd: string }>;
  agentStreamHead: Map<string, StreamItem[]>;
  agentStreamTail: Map<string, StreamItem[]>;
}
interface NoteRequest {
  isActive(): boolean;
  isTargetAllowed?(
    target: { kind: "draft"; draftId: string } | { kind: "agent"; agentId: string },
  ): boolean;
  text: string;
  files: DesignContextSelection["files"];
}
const fixtures = vi.hoisted(() => ({
  tools: null as ReturnType<typeof useWorkspaceContextTools> | null,
  context: null as ProjectContextSheetProps | null,
  conversation: null as ReturnType<typeof useWorkspaceConversation>,
  client: {},
  sessions: {} as Record<string, SessionFixture>,
  attach: vi.fn<(request: NoteRequest) => Promise<unknown>>(),
  openShare: vi.fn(),
  appActions: null as
    | null
    | Parameters<
        typeof import("@/features/agent-session/agent-app-actions/workspace").useAgentWorkspaceActions
      >[0],
}));
vi.mock("@/features/agent-session/agent-app-actions/workspace/index", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAgentWorkspaceActions: (input: NonNullable<typeof fixtures.appActions>) => {
    fixtures.appActions = input;
  },
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(
    (select: (state: unknown) => unknown) => select({ sessions: fixtures.sessions }),
    {
      getState: () => ({ sessions: fixtures.sessions }),
    },
  ),
}));
vi.mock("@/features/app-development/app-preview", () => ({ attachAgentNote: fixtures.attach }));
vi.mock("@/features/pairing/pair-device", () => ({
  useShareAppSheet: () => ({ canShare: false, sheet: null, openSheet: fixtures.openShare }),
}));
vi.mock("./sheet", () => ({
  ProjectContextSheet: (props: ProjectContextSheetProps) => {
    fixtures.context = props;
    return null;
  },
}));
function Harness({ input }: { input: WorkspaceContextToolsInput }) {
  fixtures.tools = useWorkspaceContextTools(input);
  return fixtures.tools.sheets;
}
function makeInput(
  overrides: Partial<WorkspaceContextToolsInput> = {},
): WorkspaceContextToolsInput {
  return {
    serverId: "host",
    workspaceId: "workspace",
    projectId: "project",
    projectName: "Project",
    cwd: "/project",
    client: fixtures.client as WorkspaceContextToolsInput["client"],
    active: true,
    compact: false,
    conversationTarget: { kind: "agent", agentId: "agent" },
    ...overrides,
  };
}
const selection: DesignContextSelection = { text: "Approved design context", files: [] };
function deferred() {
  let resolve!: (result: unknown) => void;
  const promise = new Promise<unknown>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}
beforeEach(() => {
  fixtures.appActions = null;
  fixtures.tools = null;
  fixtures.context = null;
  fixtures.sessions = {
    host: {
      serverInfo: { hostname: "Computer" },
      agents: new Map([["agent", { workspaceId: "workspace", cwd: "/project" }]]),
      agentStreamHead: new Map(),
      agentStreamTail: new Map(),
    },
  };
  vi.clearAllMocks();
  fixtures.attach.mockReset();
});
afterEach(cleanup);

describe("workspace context tools scope", () => {
  it("reopens after cancelling insertion, and an old completion cannot unlock the new pending insertion", async () => {
    const first = deferred();
    const second = deferred();
    fixtures.attach.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    render(<Harness input={makeInput()} />);
    act(() => fixtures.tools!.openProjectContext());
    const original = fixtures.context!.onUse(selection);
    const originalOutcome = original.catch((error: unknown) => error);
    act(() => fixtures.context!.onClose());
    act(() => fixtures.tools!.openProjectContext());
    const next = fixtures.context!.onUse(selection);
    expect(fixtures.attach).toHaveBeenCalledTimes(2);
    first.resolve({ target: "old-draft" });
    expect(await originalOutcome).toMatchObject({ message: "PROJECT_CONTEXT_INACTIVE" });
    await expect(fixtures.context!.onUse(selection)).rejects.toThrow("PROJECT_CONTEXT_INACTIVE");
    expect(fixtures.attach).toHaveBeenCalledTimes(2);
    second.resolve({ target: "current-draft" });
    await expect(next).resolves.toBeUndefined();
  });
  it("keeps Project context visible on client loss while invalidating an in-flight insertion", async () => {
    const pending = deferred();
    fixtures.attach.mockReturnValueOnce(pending.promise);
    const original = makeInput();
    const view = render(<Harness input={original} />);
    act(() => fixtures.tools!.openProjectContext());
    const attempt = fixtures.context!.onUse(selection).catch((error: unknown) => error);
    const noteRequest = fixtures.attach.mock.calls[0]![0];
    expect(noteRequest.isActive()).toBe(true);
    const disconnected = makeInput({ ...original, client: null, connected: false });
    view.rerender(<Harness input={disconnected} />);
    expect(fixtures.context!.visible).toBe(true);
    expect(fixtures.context!.client).toBeNull();
    expect(noteRequest.isActive()).toBe(false);
    pending.resolve({ target: "old-client" });
    expect(await attempt).toMatchObject({ message: "PROJECT_CONTEXT_INACTIVE" });
    expect(fixtures.context!.visible).toBe(true);
  });
  it.each(["host", "project"])("closes the sheet after a %s switch", (changedScope) => {
    const original = makeInput();
    const view = render(<Harness input={original} />);
    act(() => fixtures.tools!.openProjectContext());
    const changed = makeInput(original);
    if (changedScope === "host") changed.serverId = "other-host";
    else
      Object.assign(changed, {
        projectId: "other-project",
        workspaceId: "other-workspace",
        cwd: "/other-project",
      });
    view.rerender(<Harness input={changed} />);
    expect(fixtures.context!.visible).toBe(false);
  });
  it("without a selected conversation, passes workspace admission that rejects foreign or missing agents before hydration", async () => {
    const current = makeInput({ conversationTarget: null });
    fixtures.sessions.host!.agents.set("foreign", {
      workspaceId: "foreign-workspace",
      cwd: "/project",
    });
    fixtures.sessions.host!.agents.set("legacy", { cwd: "/project" });
    fixtures.sessions.host!.agents.set("legacy-other", { cwd: "/other-project" });
    fixtures.attach.mockResolvedValue({ target: "current-draft" });
    render(<Harness input={current} />);
    act(() => fixtures.tools!.openProjectContext());
    await fixtures.context!.onUse(selection);
    const request = fixtures.attach.mock.calls[0]![0];
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "agent" })).toBe(true);
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "foreign" })).toBe(false);
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "missing" })).toBe(false);
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "legacy" })).toBe(true);
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "legacy-other" })).toBe(false);
    expect(request.isTargetAllowed?.({ kind: "draft", draftId: "new-draft" })).toBe(true);
  });
  it("binds memory, semantic passages and recipe drafts to the selected conversation", async () => {
    fixtures.attach.mockResolvedValue({ target: "current-draft" });
    const view = render(<Harness input={makeInput()} />);
    act(() => fixtures.tools!.openProjectContext());
    const retained = fixtures.context!.onUse;
    await retained(selection);
    const request = fixtures.attach.mock.calls[0]![0];
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "agent" })).toBe(true);
    expect(request.isTargetAllowed?.({ kind: "draft", draftId: "unrelated" })).toBe(false);
    view.rerender(
      <Harness
        input={makeInput({ conversationTarget: { kind: "agent", agentId: "other-agent" } })}
      />,
    );
    await expect(retained(selection)).rejects.toThrow("PROJECT_CONTEXT_INACTIVE");
    act(() => fixtures.context!.onClose());
    const closed = fixtures.context!.onUse;
    await expect(closed(selection)).rejects.toThrow("PROJECT_CONTEXT_INACTIVE");
    expect(fixtures.attach).toHaveBeenCalledOnce();
  });
});

function ConversationProbe() {
  fixtures.conversation = useWorkspaceConversation();
  return null;
}
function ConversationHarness({ input }: { input: WorkspaceContextToolsInput }) {
  const tools = useWorkspaceContextTools(input);
  return tools.withConversation(<ConversationProbe />);
}

it("gives workspace message menus the visible conversation", () => {
  const view = render(<ConversationHarness input={makeInput()} />);
  const visible = { serverId: "host", workspaceId: "workspace", agentId: "agent" };
  expect(fixtures.conversation).toEqual(visible);
  expect(fixtures.appActions).toEqual({ ...visible, active: true });
  view.rerender(<ConversationHarness input={makeInput({ active: false })} />);
  expect(fixtures.conversation).toBeNull();
  expect(fixtures.appActions?.active).toBe(false);
});

it("leaves a foreign workspace agent out even when its checkout path matches", () => {
  fixtures.sessions.host!.agents.set("agent", {
    workspaceId: "foreign-workspace",
    cwd: "/project",
  });
  render(<ConversationHarness input={makeInput()} />);
  expect(fixtures.conversation).toBeNull();
});
