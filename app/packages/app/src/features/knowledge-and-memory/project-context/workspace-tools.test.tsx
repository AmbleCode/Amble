/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceContextTools, type WorkspaceContextToolsInput } from "./workspace-tools";
import { useWorkspaceReviewEntry } from "@/features/review/review-packet/entry";
import type { ProjectContextSheetProps } from "./sheet";
import type { ReviewPacketSheetProps } from "@/features/review/review-packet";
import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import type {
  AttachmentMetadata,
  UserComposerAttachment,
  WorkspaceComposerAttachment,
} from "@/attachments/types";
import type { StreamItem } from "@/types/stream";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import { buildWorkspaceAttachmentScopeKey } from "@/attachments/workspace-attachments-store";

interface SessionFixture {
  serverInfo: { hostname: string; permissions?: string[] };
  clientGeneration?: number;
  agents: Map<string, { workspaceId?: string; cwd: string }>;
  agentStreamHead: Map<string, StreamItem[]>;
  agentStreamTail: Map<string, StreamItem[]>;
  workspaces?: Map<string, { projectId: string; workspaceDirectory: string }>;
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
  review: null as ReviewPacketSheetProps | null,
  sessions: {} as Record<string, SessionFixture>,
  drafts: {} as Record<string, { attachments: UserComposerAttachment[] }>,
  annotations: {} as Record<string, readonly WorkspaceComposerAttachment[]>,
  attach: vi.fn<(request: NoteRequest) => Promise<unknown>>(),
  linked: vi.fn<(items: readonly StreamItem[]) => { screenshots: unknown[] }>(),
  openShare: vi.fn(),
  reviewEntry: null as ReturnType<typeof useWorkspaceReviewEntry>,
  canonicalArtifacts: vi.fn(() => []),
  client: {},
  runtime: {
    client: null as unknown,
    clientGeneration: 0,
    connectionEpoch: 0,
    connectionStatus: "online",
    authFailureReason: null as string | null,
  },
  appActions: null as
    | null
    | Parameters<
        typeof import("@/features/agent-session/agent-app-actions/workspace").useAgentWorkspaceActions
      >[0],
}));
vi.mock("@/features/agent-session/agent-app-actions/workspace", () => ({
  useAgentWorkspaceActions: (input: NonNullable<typeof fixtures.appActions>) => {
    fixtures.appActions = input;
  },
}));
vi.mock("@/runtime/host-runtime", () => {
  const runtime = { getSnapshot: () => fixtures.runtime };
  return {
    getHostRuntimeStore: () => runtime,
    useHostRuntimeSnapshot: () => fixtures.runtime,
    isHostRuntimeConnected: (snapshot: typeof fixtures.runtime | null) =>
      snapshot?.connectionStatus === "online",
  };
});
vi.mock("@/features/agent-session/artifacts-library", () => ({
  collectLibraryArtifacts: fixtures.canonicalArtifacts,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(
    (select: (state: unknown) => unknown) => select({ sessions: fixtures.sessions }),
    {
      getState: () => ({ sessions: fixtures.sessions }),
    },
  ),
}));
vi.mock("@/stores/draft-store", () => ({
  useDraftStore: Object.assign(
    (select: (state: unknown) => unknown) => select({ drafts: fixtures.drafts }),
    { getState: () => ({ getDraftInput: (key: string) => fixtures.drafts[key] }) },
  ),
}));
vi.mock("@/attachments/workspace-attachments-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/attachments/workspace-attachments-store")>()),
  useWorkspaceAttachmentsStore: (select: (state: unknown) => unknown) =>
    select({ attachmentsByScope: fixtures.annotations }),
}));
vi.mock("@/features/app-development/app-preview", () => ({ attachAgentNote: fixtures.attach }));
vi.mock("@/features/pairing/pair-device", () => ({
  useShareAppSheet: () => ({ canShare: false, sheet: null, openSheet: fixtures.openShare }),
}));
vi.mock("@/features/agent-session/agent-artifacts", () => ({
  collectLinkedArtifacts: fixtures.linked,
}));
vi.mock("./sheet", () => ({
  ProjectContextSheet: (props: ProjectContextSheetProps) => {
    fixtures.context = props;
    return null;
  },
}));
vi.mock("@/features/review/review-packet", () => ({
  ReviewPacketSheet: (props: ReviewPacketSheetProps) => {
    fixtures.review = props;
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
function metadata(id: string): AttachmentMetadata {
  return {
    id,
    fileName: `${id}.png`,
    mimeType: "image/png",
    storageType: "web-indexeddb",
    storageKey: id,
    createdAt: 1,
  };
}
function attachmentScope(scope: WorkspaceContextToolsInput): string {
  return buildWorkspaceAttachmentScopeKey({
    serverId: scope.serverId,
    workspaceId: scope.workspaceId,
    cwd: scope.cwd ?? "",
  });
}
function annotation(id: string): WorkspaceComposerAttachment {
  return {
    kind: "browser_element",
    attachment: {
      url: "http://localhost:3000",
      selector: "button",
      tag: "BUTTON",
      text: "Save",
      outerHTML: "<button>Save</button>",
      computedStyles: {},
      boundingRect: { x: 0, y: 0, width: 44, height: 44 },
      reactSource: null,
      parentChain: [],
      children: [],
      formatted: "Save button",
      screenshot: metadata(id),
      comment: "Increase contrast",
    },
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
  Object.assign(fixtures.runtime, {
    client: fixtures.client,
    clientGeneration: 0,
    connectionEpoch: 0,
    connectionStatus: "online",
    authFailureReason: null,
  });
  fixtures.tools = null;
  fixtures.context = null;
  fixtures.review = null;
  fixtures.sessions = {
    host: {
      serverInfo: { hostname: "Computer" },
      agents: new Map([["agent", { workspaceId: "workspace", cwd: "/project" }]]),
      agentStreamHead: new Map(),
      agentStreamTail: new Map(),
    },
  };
  fixtures.drafts = {};
  fixtures.annotations = {};
  vi.clearAllMocks();
  fixtures.attach.mockReset();
  fixtures.linked.mockReset();
  fixtures.linked.mockImplementation((items) => ({
    screenshots: items.length
      ? [{ id: "agent-image", label: "Agent image", metadata: metadata("agent-image") }]
      : [],
  }));
});
afterEach(cleanup);

describe("workspace context tools scope", () => {
  it("prepares review through the existing opener and fences retained agent actions", () => {
    const input = makeInput();
    fixtures.sessions.host!.serverInfo.permissions = ["workspace.read", "workspace.write"];
    fixtures.sessions.host!.workspaces = new Map([
      ["workspace", { projectId: "project", workspaceDirectory: "/project" }],
    ]);
    const view = render(<Harness input={input} />);
    const retained = fixtures.appActions!;
    expect(retained).toMatchObject({
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
      active: true,
    });
    expect(retained.current()).toBe(true);
    act(() => retained.openReview());
    expect(fixtures.review?.visible).toBe(true);
    expect(fixtures.attach).not.toHaveBeenCalled();
    expect(fixtures.openShare).not.toHaveBeenCalled();
    fixtures.sessions.host!.serverInfo.permissions = [];
    expect(retained.current()).toBe(false);
    const inactiveInput = makeInput({ ...input, active: false });
    view.rerender(<Harness input={inactiveInput} />);
    expect(fixtures.appActions?.active).toBe(false);
    expect(retained.current()).toBe(false);
  });
  it("retires history authority on permission-only loss and a same-client reconnect", () => {
    const input = makeInput();
    fixtures.sessions.host!.clientGeneration = 4;
    fixtures.sessions.host!.serverInfo.permissions = ["workspace.read"];
    const view = render(<Harness input={input} />);
    const original = fixtures.review!.verificationContext!;
    expect(original.access).toBe("allowed");
    expect(original.isCurrentAuthority!()).toBe(true);
    fixtures.sessions.host = {
      ...fixtures.sessions.host!,
      serverInfo: { hostname: "Computer", permissions: [] },
    };
    expect(original.isCurrentAuthority!()).toBe(false); // No rerender or client generation change required.
    view.rerender(<Harness input={input} />);
    expect(fixtures.review!.verificationContext!.authorityRevision).not.toBe(
      original.authorityRevision,
    );
    expect(fixtures.review!.verificationContext!.access).toBe("denied");
    expect(fixtures.sessions.host!.clientGeneration).toBe(4);

    fixtures.sessions.host = {
      ...fixtures.sessions.host!,
      serverInfo: { hostname: "Computer", permissions: ["workspace.read"] },
    };
    view.rerender(<Harness input={input} />);
    const restored = fixtures.review!.verificationContext!;
    expect(restored.access).toBe("allowed");
    expect(restored.isCurrentAuthority!()).toBe(true);
    expect(original.isCurrentAuthority!()).toBe(false);
    fixtures.runtime.connectionEpoch++;
    expect(restored.isCurrentAuthority!()).toBe(false);
    view.rerender(<Harness input={input} />);
    expect(fixtures.review!.verificationContext!.authorityRevision).not.toBe(
      restored.authorityRevision,
    );
    expect(fixtures.review!.client).toBe(input.client);
  });
  it("offers history links only from the matching selected conversation's canonical rows", () => {
    const canonical = {
      kind: "assistant_message",
      id: "saved-row",
      text: "[Result](result.png)",
      timestamp: new Date("2026-10-16T12:00:00Z"),
      timelineCursor: { epoch: "saved-epoch", seq: 4 },
    } as StreamItem;
    const unsaved = { ...canonical, id: "unsaved-row", timelineCursor: undefined };
    fixtures.sessions.host!.agentStreamHead.set("agent", [canonical, unsaved]);
    render(<Harness input={makeInput()} />);
    expect(fixtures.review!.verificationContext).toMatchObject({
      projectId: "project",
      conversationId: "agent",
    });
    expect(fixtures.canonicalArtifacts).toHaveBeenCalledWith(
      expect.objectContaining({
        serverId: "host",
        projectId: "project",
        workspaceId: "workspace",
        cwd: "/project",
        agentId: "agent",
      }),
      [canonical],
    );
  });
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
  it.each(["host", "project"])(
    "closes old sheets and removes old media after a %s switch",
    (changedScope) => {
      const original = makeInput();
      fixtures.annotations[attachmentScope(original)] = [annotation("old-annotation")];
      const view = render(<Harness input={original} />);
      act(() => {
        fixtures.tools!.openProjectContext();
        fixtures.tools!.openReviewPacket();
      });
      expect(fixtures.review!.screenshots?.map((image) => image.id)).toEqual(["old-annotation"]);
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
      expect(fixtures.review!.visible).toBe(false);
      expect(fixtures.review!.screenshots).toEqual([]);
    },
  );
  it("excludes an explicitly foreign workspace agent even when its checkout path matches", () => {
    const current = makeInput();
    fixtures.sessions.host!.agents.set("agent", {
      workspaceId: "foreign-workspace",
      cwd: "/project",
    });
    fixtures.sessions.host!.agentStreamHead.set("agent", [
      { id: "foreign-provider-artifact" },
    ] as unknown as StreamItem[]);
    const draftKey = buildDraftStoreKey({ serverId: "host", agentId: "agent" });
    fixtures.drafts[draftKey] = {
      attachments: [{ kind: "image", metadata: metadata("foreign-draft-image") }],
    };
    render(<Harness input={current} />);
    expect(fixtures.context!.agent).toBeNull();
    expect(fixtures.review!.conversation).toBeNull();
    expect(fixtures.review!.screenshots).toEqual([]);
    expect(fixtures.review!.verificationContext?.conversationId).toBeUndefined();
    expect(fixtures.review!.verificationContext?.artifacts).toEqual([]);
    expect(fixtures.linked).toHaveBeenLastCalledWith([], "/project");
  });
  it("includes only preview annotations owned by the exact host and workspace", () => {
    const current = makeInput();
    fixtures.annotations[attachmentScope(current)] = [annotation("current-annotation")];
    fixtures.annotations[attachmentScope({ ...current, workspaceId: "foreign-workspace" })] = [
      annotation("foreign-workspace-annotation"),
    ];
    fixtures.annotations[attachmentScope({ ...current, serverId: "foreign-host" })] = [
      annotation("foreign-host-annotation"),
    ];
    render(<Harness input={current} />);
    expect(fixtures.review!.screenshots?.map((image) => image.id)).toEqual(["current-annotation"]);
    expect(fixtures.review!.screenshots?.[0]?.annotation).toBe("Increase contrast");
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

describe("review next actions", () => {
  it("opens a validated historical commit through its existing owner and rejects retained callbacks", () => {
    const onOpenReviewCommit = vi.fn();
    const view = render(<Harness input={makeInput({ onOpenReviewCommit })} />);
    act(() => fixtures.tools!.openReviewPacket());
    const retained = fixtures.review!.onOpenReviewCommit!;
    act(() => retained("current working file"));
    expect(onOpenReviewCommit).not.toHaveBeenCalled();
    act(() => retained("a".repeat(40)));
    expect(onOpenReviewCommit).toHaveBeenCalledExactlyOnceWith("a".repeat(40));
    expect(fixtures.review!.visible).toBe(false);
    act(() => fixtures.tools!.openReviewPacket());
    view.rerender(
      <Harness
        input={makeInput({
          onOpenReviewCommit,
          conversationTarget: { kind: "agent", agentId: "other" },
        })}
      />,
    );
    act(() => retained("b".repeat(40)));
    expect(onOpenReviewCommit).toHaveBeenCalledOnce();
  });
  it("rejects old repair callbacks and admits only the newly focused conversation after a same-workspace switch", async () => {
    fixtures.attach.mockResolvedValue({ target: "current-draft" });
    fixtures.sessions.host!.agents.set("other-agent", {
      workspaceId: "workspace",
      cwd: "/project",
    });
    const view = render(<Harness input={makeInput()} />);
    act(() => fixtures.tools!.openReviewPacket());
    const oldRepair = fixtures.review!.onRepair!;
    view.rerender(
      <Harness
        input={makeInput({ conversationTarget: { kind: "agent", agentId: "other-agent" } })}
      />,
    );
    expect(fixtures.review!.visible).toBe(false);
    act(() => fixtures.tools!.openReviewPacket());
    await expect(oldRepair("Old failure")).rejects.toThrow("REVIEW_REPAIR_DRAFT_INACTIVE");
    await fixtures.review!.onRepair!("New selected failure");
    const request = fixtures.attach.mock.calls[0]![0];
    expect(request.text).toBe("New selected failure");
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "other-agent" })).toBe(true);
    expect(request.isTargetAllowed?.({ kind: "agent", agentId: "agent" })).toBe(false);
    expect(request.isTargetAllowed?.({ kind: "draft", draftId: "unrelated" })).toBe(false);
  });
  it("opens the same packet and delegates Changes, Try and artifact navigation only on explicit selection", () => {
    const onReviewChanges = vi.fn();
    const onTryApp = vi.fn();
    const onOpenReviewFile = vi.fn();
    render(<Harness input={makeInput({ onReviewChanges, onTryApp, onOpenReviewFile })} />);
    expect(onReviewChanges).not.toHaveBeenCalled();
    expect(onTryApp).not.toHaveBeenCalled();
    expect(fixtures.review!.conversation).toEqual({
      serverId: "host",
      workspaceId: "workspace",
      agentId: "agent",
    });
    act(() => fixtures.tools!.openReviewPacket());
    expect(fixtures.review!.visible).toBe(true);
    const repeated = fixtures.review!.onReviewChanges!;
    act(() => {
      repeated();
      repeated();
    });
    expect(onReviewChanges).toHaveBeenCalledOnce();
    expect(fixtures.review!.visible).toBe(false);
    act(() => fixtures.tools!.openReviewPacket());
    act(() => fixtures.review!.onTryApp!());
    expect(onTryApp).toHaveBeenCalledOnce();
    expect(fixtures.review!.visible).toBe(false);
    act(() => fixtures.tools!.openReviewPacket());
    const request = {
      location: { path: "output.pdf", lineStart: 3 },
      disposition: "side" as const,
    };
    act(() => fixtures.review!.onOpenReviewFile!(request));
    expect(onOpenReviewFile).toHaveBeenCalledWith(request);
    expect(fixtures.review!.visible).toBe(false);
    expect(fixtures.attach).not.toHaveBeenCalled();
    expect(fixtures.openShare).not.toHaveBeenCalled();
  });

  it.each(["serverId", "workspaceId", "agentId", "offline", "inactive", "unmount"])(
    "rejects retained navigation callbacks after %s changes",
    (change) => {
      const onTryApp = vi.fn();
      const input = makeInput({ onTryApp });
      const view = render(<Harness input={input} />);
      act(() => fixtures.tools!.openReviewPacket());
      const retained = fixtures.review!.onTryApp!;
      if (change === "unmount") view.unmount();
      else {
        const next = makeInput(input);
        if (change === "serverId") next.serverId = "other-host";
        if (change === "workspaceId") next.workspaceId = "other-workspace";
        if (change === "agentId")
          next.conversationTarget = { kind: "agent", agentId: "other-agent" };
        if (change === "offline") next.connected = false;
        if (change === "inactive") next.active = false;
        view.rerender(<Harness input={next} />);
        if (["serverId", "workspaceId", "agentId"].includes(change))
          act(() => fixtures.tools!.openReviewPacket());
      }
      act(retained);
      expect(onTryApp).not.toHaveBeenCalled();
    },
  );
});

it("review repair composition preserves host/workspace admission and rejects a completion after closure", async () => {
  const finish = deferred();
  fixtures.attach.mockReturnValueOnce(finish.promise);
  render(<Harness input={makeInput()} />);
  act(() => fixtures.tools!.openReviewPacket());
  const repair = fixtures.review!.onRepair!("Repair selected test failure");
  const outcome = repair.catch((error: unknown) => error);
  expect(fixtures.attach.mock.calls[0]![0].text).toBe("Repair selected test failure");
  expect(fixtures.attach.mock.calls[0]![0].files).toEqual([]);
  expect(
    fixtures.attach.mock.calls[0]![0].isTargetAllowed?.({ kind: "agent", agentId: "missing" }),
  ).toBe(false);
  act(() => fixtures.review!.onClose());
  expect(fixtures.attach.mock.calls[0]![0].isActive()).toBe(false);
  finish.resolve({ target: "current-draft" });
  expect(await outcome).toMatchObject({ message: "PROJECT_CONTEXT_INACTIVE" });
  await expect(fixtures.review!.onRepair!("Another repair")).rejects.toThrow(
    "REVIEW_REPAIR_DRAFT_INACTIVE",
  );
});

function ReviewEntryProbe() {
  const entry = useWorkspaceReviewEntry();
  fixtures.reviewEntry = entry;
  return null;
}
function ReviewEntryHarness({ input }: { input: WorkspaceContextToolsInput }) {
  const tools = useWorkspaceContextTools(input);
  return (
    <>
      {tools.withReviewEntry(<ReviewEntryProbe />)}
      {tools.sheets}
    </>
  );
}

it("gives workspace message menus the review entry for the visible conversation", () => {
  fixtures.sessions.host = {
    serverInfo: { hostname: "Host" },
    agents: new Map([["agent", { workspaceId: "workspace", cwd: "/project" }]]),
    agentStreamHead: new Map(),
    agentStreamTail: new Map(),
  };
  const view = render(<ReviewEntryHarness input={makeInput()} />);
  expect(fixtures.reviewEntry?.target).toEqual({
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
  });
  act(() => fixtures.reviewEntry!.open(fixtures.reviewEntry!.target));
  expect(fixtures.review?.visible).toBe(true);
  view.rerender(<ReviewEntryHarness input={makeInput({ active: false })} />);
  expect(fixtures.reviewEntry).toBeNull();
});
