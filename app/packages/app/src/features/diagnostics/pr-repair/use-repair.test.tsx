/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  AgentMessageRejectedError,
  DaemonClient,
  type DaemonTransport,
} from "@getpaseo/client/internal/daemon-client";
// The client loads this lazily on its first connection. Load it with the file, so a busy runner
// does not count compiling it against the connection setup below.
import type { RepairGitState } from "./use-repair";
import { useGitHubRepair, type GitHubFeedbackProps } from "./use-repair";
import { actionableFeedback, repairScopeKey } from "./model";
import { EMPTY_REPAIR_DRAFT, useRepairStore } from "./store";
import { repairContext, repairPr } from "./fixtures";

// Awaited here rather than imported for its effect, so the file still loads it up front.
await import("@getpaseo/protocol/validation/ws-outbound");

const boundary = vi.hoisted(() => ({
  active: true,
  epoch: 1,
  generation: 1,
  permissions: ["workspace.read", "workspace.write"],
  nextId: 0,
  client: {
    searchForge: vi.fn<(options: unknown) => Promise<unknown>>(),
    sendAgentMessage: vi.fn<(agentId: string, prompt: string, options: unknown) => Promise<void>>(),
  },
}));
// Exercise the actual hook/store/workflow. Only external host/retained-view owners and
// unrelated test-evidence observation are injected; rerender delivers their state changes.
vi.mock("@/runtime/host-runtime", () => {
  const snapshot = () => ({
    client: boundary.client,
    connectionStatus: "online",
    clientGeneration: boundary.generation,
    connectionEpoch: boundary.epoch,
  });
  return {
    getHostRuntimeStore: () => ({ getSnapshot: snapshot }),
    useHostRuntimeSnapshot: snapshot,
  };
});
vi.mock("@/stores/session-store", () => {
  const state = () => ({
    sessions: {
      host: {
        client: boundary.client,
        clientGeneration: boundary.generation,
        serverInfo: {
          permissions: boundary.permissions,
          features: { crossHostAgentSafeSend: true },
        },
        agents: new Map([
          [
            "agent",
            {
              id: "agent",
              title: "Selected agent",
              cwd: "/repo/pr",
              workspaceId: "workspace",
              provider: "codex",
              model: "selected-model",
              archivedAt: null,
            },
          ],
        ]),
        workspaces: new Map([
          [
            "workspace",
            { workspaceDirectory: "/repo/pr", projectId: "project", archivingAt: null },
          ],
        ]),
        agentStreamHead: new Map(),
        agentStreamTail: new Map(),
        agentAuthoritativeHistoryApplied: new Map(),
      },
    },
  });
  return {
    useSessionStore: Object.assign(
      (selector: (value: ReturnType<typeof state>) => unknown) => selector(state()),
      { getState: state },
    ),
    selectAgentTurnPresentation: () => ({ isActive: false }),
  };
});
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => boundary.active }));
vi.mock("expo-crypto", () => ({ randomUUID: () => `message-${++boundary.nextId}` }));
vi.mock("@/features/verification/project-tests/use-test-evidence", () => ({
  useTestEvidenceReceipts: () => ({ busy: false, checkContent: async () => {} }),
}));
vi.mock("@/features/verification/project-tests", () => {
  const state = () => ({ records: {} });
  return {
    useTestEvidenceStore: Object.assign(
      (selector: (value: ReturnType<typeof state>) => unknown) => selector(state()),
      { getState: state },
    ),
    testEvidenceKey: () => "evidence",
    evidenceFreshness: () => "unknown",
  };
});
vi.mock("@/features/task-modes", () => ({
  buildTaskModePrompt: ({ text }: { text: string }) => text,
}));

const page = {
  authState: "authenticated",
  error: null,
  items: [
    {
      kind: "issue",
      number: 1,
      title: "Keep selection",
      state: "open",
      labels: [],
      body: "Current issue source",
      url: "https://github.com/owner/repo/issues/1",
    },
  ],
};
const key = repairScopeKey(repairContext().scope);
const feedbackId = actionableFeedback(repairPr())[0]!.id;
function props(): GitHubFeedbackProps {
  const context = repairContext();
  return {
    scope: context.scope,
    data: repairPr(),
    loading: false,
    failed: false,
    tools: true,
    // Other Git workbench fields are irrelevant to the hook; authority and source pins are real inputs.
    git: {
      load: "loaded",
      pending: false,
      snapshot: { branch: context.branch, head: context.revision, stateToken: context.stateToken },
    } as RepairGitState,
  };
}
const wireClients = new Set<DaemonClient>();
const closingWireClients = new WeakMap<DaemonClient, Promise<void>>();

function closeWireClient(client: DaemonClient): Promise<void> {
  const previous = closingWireClients.get(client);
  if (previous) return previous;
  const closing = client.close().then(() => {
    wireClients.delete(client);
    return undefined;
  });
  closingWireClients.set(client, closing);
  return closing;
}

async function closeWireClients(): Promise<void> {
  const results = await Promise.allSettled([...wireClients].map(closeWireClient));
  for (const result of results) {
    if (result.status === "rejected") throw result.reason;
  }
}

// Match the Client owner's real warm connection. Cold validation is qualified
// before behavior cases; task sends and assertions stay in their existing rows.
beforeAll(async () => {
  try {
    await negativeWireClient("No task is sent during connection setup");
  } finally {
    await closeWireClients();
  }
});
beforeEach(() => {
  boundary.active = true;
  boundary.epoch = 1;
  boundary.generation = 1;
  boundary.nextId = 0;
  boundary.permissions = ["workspace.read", "workspace.write"];
  boundary.client.searchForge.mockReset().mockResolvedValue(page);
  boundary.client.sendAgentMessage.mockReset().mockResolvedValue(undefined);
  useRepairStore.setState({
    scopes: {
      [key]: {
        ...EMPTY_REPAIR_DRAFT,
        toolsEnabled: true,
        agentId: "agent",
        selected: [feedbackId],
      },
    },
  });
});
afterEach(async () => {
  try {
    cleanup();
  } finally {
    await closeWireClients();
  }
});
afterAll(closeWireClients);
type Hook = ReturnType<typeof useGitHubRepair>;
async function loadAndSelect(read: () => Hook) {
  await act(async () => {
    await read().loadIssues();
  });
  act(() =>
    useRepairStore.getState().edit(key, (draft) => ({ ...draft, selectedIssues: ["issue:1"] })),
  );
  expect(read().canTriage).toBe(true);
}

// Run the real client send/correlation path through an injected in-memory transport.
// These wire negatives model the existing host catch after pending/start/receipt
// failures; they carry no negotiated proof of non-admission. No host is contacted.
async function negativeWireClient(errorText: string) {
  let onOpen = () => {};
  let receive: Parameters<DaemonTransport["onMessage"]>[0] = () => {};
  let transportReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    transportReady = resolve;
  });
  const requests: Array<{ requestId: string; agentId: string; messageId: string }> = [];
  const transport: DaemonTransport = {
    send: (data) => {
      if (typeof data !== "string") return;
      const frame = JSON.parse(data) as {
        type: string;
        message?: {
          type: string;
          requestId: string;
          agentId: string;
          messageId: string;
        };
      };
      if (frame.type === "ping") {
        receive(JSON.stringify({ type: "pong" }), false);
        return;
      }
      const request = frame.message;
      if (frame.type !== "session" || request?.type !== "send_agent_message_request") return;
      requests.push(request);
      queueMicrotask(() =>
        receive(
          JSON.stringify({
            type: "session",
            message: {
              type: "send_agent_message_response",
              payload: {
                requestId: request.requestId,
                agentId: request.agentId,
                accepted: false,
                error: errorText,
              },
            },
          }),
          false,
        ),
      );
    },
    close: () => {},
    onOpen: (handler) => {
      onOpen = handler;
      return () => {};
    },
    onMessage: (handler) => {
      receive = handler;
      // Handlers attach in order; resolving here means onOpen and onMessage are both wired
      // before the fixture drives the connection.
      transportReady();
      return () => {};
    },
    onClose: () => () => {},
    onError: () => () => {},
  };
  const client = new DaemonClient({
    url: "ws://pr-repair.invalid",
    clientId: "pr-repair-negative-fixture",
    reconnect: { enabled: false },
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    transportFactory: () => {
      return transport;
    },
  });
  // Own every constructed client before connect or its first awaited setup.
  wireClients.add(client);
  try {
    const connected = client.connect();
    await Promise.race([ready, connected]);
    onOpen();
    receive(
      JSON.stringify({
        type: "session",
        message: {
          type: "status",
          payload: {
            status: "server_info",
            serverId: "host",
            hostname: null,
            version: null,
            features: { crossHostAgentSafeSend: true },
          },
        },
      }),
      false,
    );
    await connected;
    return { client, requests };
  } catch (error) {
    await closeWireClient(client);
    throw error;
  }
}

const ambiguousNegatives = [
  { failure: "pending receipt", errorText: "agent_request_outcome_unknown" },
  {
    failure: "post-dispatch start timeout",
    errorText: "codex run did not start within 60 seconds (phase: run start)",
  },
  {
    failure: "post-send completed receipt write",
    errorText: "Synthetic completed receipt write failed",
  },
] as const;
const ambiguousTasks = ambiguousNegatives.flatMap((failure) =>
  (["repair", "review", "triage"] as const).map((kind) => Object.assign({}, failure, { kind })),
);
it.each(ambiguousTasks)(
  "actual matching negative from $failure keeps $kind reserved",
  async ({ errorText, kind }) => {
    const { client, requests } = await negativeWireClient(errorText);
    boundary.client.sendAgentMessage.mockImplementation(async (agentId, prompt, options) => {
      await client.sendAgentMessage(
        agentId,
        prompt,
        options as Parameters<DaemonClient["sendAgentMessage"]>[2],
      );
    });
    try {
      useRepairStore.setState({
        scopes: {
          [key]: {
            ...EMPTY_REPAIR_DRAFT,
            toolsEnabled: true,
            agentId: "agent",
            selected: [feedbackId],
          },
        },
      });
      const view = renderHook(() => useGitHubRepair(props()));
      try {
        if (kind === "triage") await loadAndSelect(() => view.result.current);
        const before = requests.length;
        await act(async () => {
          if (kind === "repair") await view.result.current.assign();
          else await view.result.current.draftTask(kind);
        });
        expect(requests).toHaveLength(before + 1);
        const messageId = requests.at(-1)!.messageId;
        expect(messageId).toBeTruthy();
        expect(requests.at(-1)?.agentId).toBe("agent");
        expect(view.result.current.notice).toBe("deliveryUnknown");
        act(() => {
          view.result.current.confirmAssignment(messageId, "agent");
          view.result.current.prepareAnotherDraft();
          // Even a stale/reselected repair checkbox cannot release the assigned item.
          if (kind === "repair")
            view.result.current.edit((draft) => ({ ...draft, selected: [feedbackId] }));
        });
        expect(view.result.current.canAct()).toBe(true);
        await act(async () => {
          if (kind === "repair") await view.result.current.assign();
          else await view.result.current.draftTask(kind);
        });
        expect(requests).toHaveLength(before + 1);
        const draft = view.result.current.draft;
        if (kind === "repair") {
          expect(draft.records[feedbackId]).toMatchObject({
            status: "assigned",
            attempts: [{ messageId, delivery: "unknown" }],
          });
          expect(draft.records[feedbackId]?.attempts).toHaveLength(1);
          expect(draft.records[feedbackId]?.feedback.id).toBe(feedbackId);
        } else {
          expect(draft.draftTask).toMatchObject({
            messageId,
            agentId: "agent",
            outcome: "unknown",
          });
          expect(draft.draftTaskHistory).toEqual([]);
          if (kind === "triage") {
            expect(draft.selectedIssues).toEqual(["issue:1"]);
            expect(draft.issues).toHaveLength(1);
          }
        }
      } finally {
        view.unmount();
      }
      expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
    } finally {
      await closeWireClient(client);
    }
  },
);

it.each(["same-client reconnect", "client replacement", "hidden view", "permission retirement"])(
  "requires a new issue read after %s, even when broad action authority returns",
  async (retirement) => {
    const view = renderHook(() => useGitHubRepair(props()));
    await loadAndSelect(() => view.result.current);
    const oldTriage = view.result.current.draftTask,
      originalClient = boundary.client;
    if (retirement === "same-client reconnect") boundary.epoch++;
    if (retirement === "client replacement") boundary.client = { ...boundary.client };
    if (retirement === "hidden view") boundary.active = false;
    if (retirement === "permission retirement") boundary.permissions = [];
    view.rerender();
    boundary.active = true;
    boundary.permissions = ["workspace.read", "workspace.write"];
    view.rerender();
    if (retirement === "same-client reconnect") expect(boundary.client).toBe(originalClient);
    expect(view.result.current.canAct()).toBe(true);
    expect(view.result.current.canTriage).toBe(false);
    expect(view.result.current.draft.selectedIssues).toEqual(["issue:1"]);
    await act(async () => {
      await oldTriage("triage");
    });
    expect(boundary.client.sendAgentMessage).not.toHaveBeenCalled();
    await loadAndSelect(() => view.result.current);
    expect(boundary.client.sendAgentMessage).not.toHaveBeenCalled();
    await act(async () => {
      await view.result.current.draftTask("triage");
    });
    expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
  },
);

it("keeps denied issue bytes hidden during a retry and preserves selection until a current read succeeds", async () => {
  const view = renderHook(() => useGitHubRepair(props()));
  await loadAndSelect(() => view.result.current);
  boundary.client.searchForge.mockResolvedValueOnce({ ...page, authState: "unauthenticated" });
  await act(async () => {
    await view.result.current.loadIssues();
  });
  expect(view.result.current.issuesState).toBe("denied");
  expect(view.result.current.issues).toEqual([]);
  expect(view.result.current.draft.issues).toHaveLength(1);
  expect(view.result.current.draft.selectedIssues).toEqual(["issue:1"]);
  await act(async () => {
    await view.result.current.draftTask("triage");
  });
  expect(boundary.client.sendAgentMessage).not.toHaveBeenCalled();
  boundary.client.searchForge.mockResolvedValueOnce({ ...page, error: "unavailable" });
  await act(async () => {
    await view.result.current.loadIssues();
  });
  expect(view.result.current.issuesState).toBe("failedLoad");
  expect(view.result.current.issues).toEqual([]);
  let finish!: (value: typeof page) => void, pending!: Promise<void>;
  boundary.client.searchForge.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await act(async () => {
    pending = view.result.current.loadIssues();
    await Promise.resolve();
  });
  expect(view.result.current.issuesState).toBe("loading");
  expect(view.result.current.issues).toEqual([]);
  expect(view.result.current.canTriage).toBe(false);
  await act(async () => {
    finish(page);
    await pending;
  });
  expect(view.result.current.issues).toHaveLength(1);
  expect(view.result.current.canTriage).toBe(true);
  await act(async () => {
    await view.result.current.draftTask("triage");
  });
  expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
});

it("a failed reload retains last-known issues but never permits triage until a fresh read", async () => {
  const view = renderHook(() => useGitHubRepair(props()));
  await loadAndSelect(() => view.result.current);
  boundary.client.searchForge.mockResolvedValueOnce({ ...page, error: "unavailable" });
  await act(async () => {
    await view.result.current.loadIssues();
  });
  expect(view.result.current.issuesState).toBe("failedLoad");
  expect(view.result.current.issues).toHaveLength(1);
  expect(view.result.current.canTriage).toBe(false);
  await act(async () => {
    await view.result.current.draftTask("triage");
  });
  expect(boundary.client.sendAgentMessage).not.toHaveBeenCalled();
  await loadAndSelect(() => view.result.current);
  await act(async () => {
    await view.result.current.draftTask("triage");
  });
  expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
});

it("a remounted hook never inherits dispatch authority from retained issue drafts", async () => {
  const first = renderHook(() => useGitHubRepair(props()));
  await loadAndSelect(() => first.result.current);
  first.unmount();
  const second = renderHook(() => useGitHubRepair(props()));
  expect(second.result.current.draft.selectedIssues).toEqual(["issue:1"]);
  expect(second.result.current.canTriage).toBe(false);
  await act(async () => {
    await second.result.current.draftTask("triage");
  });
  expect(boundary.client.sendAgentMessage).not.toHaveBeenCalled();
});

it("a retired in-flight issue read cannot replace retained source or regain eligibility", async () => {
  const view = renderHook(() => useGitHubRepair(props()));
  await loadAndSelect(() => view.result.current);
  let finish!: (value: typeof page) => void, pending!: Promise<void>;
  boundary.client.searchForge.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await act(async () => {
    pending = view.result.current.loadIssues();
    await Promise.resolve();
  });
  boundary.epoch++;
  view.rerender();
  await act(async () => {
    finish({ ...page, items: [{ ...page.items[0]!, title: "Late replacement" }] });
    await pending;
  });
  expect(view.result.current.draft.issues[0]?.label).toBe("#1 Keep selection");
  expect(view.result.current.issuesState).toBe("idle");
  expect(view.result.current.canTriage).toBe(false);
  await act(async () => {
    await view.result.current.draftTask("triage");
  });
  expect(boundary.client.sendAgentMessage).not.toHaveBeenCalled();
});

it("only a proven before-dispatch repair rejection restores selection for explicit retry", async () => {
  const view = renderHook(() => useGitHubRepair(props()));
  boundary.client.sendAgentMessage.mockImplementationOnce(async (agentId, _text, options) => {
    throw new AgentMessageRejectedError(
      agentId,
      (options as { messageId: string }).messageId,
      "before-dispatch",
      "Client precheck refused",
    );
  });
  await act(async () => {
    await view.result.current.assign();
  });
  expect(view.result.current.draft.records[feedbackId]).toMatchObject({
    status: "open",
    attempts: [{ delivery: "rejected" }],
  });
  expect(view.result.current.draft.selected).toContain(feedbackId);
  expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
  boundary.permissions = [];
  view.rerender();
  await act(async () => {
    await view.result.current.assign();
  });
  expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
  boundary.permissions = ["workspace.read", "workspace.write"];
  view.rerender();
  await act(async () => {
    await view.result.current.assign();
  });
  expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(2);
  expect(
    view.result.current.draft.records[feedbackId]?.attempts.map((attempt) => attempt.delivery),
  ).toEqual(["rejected", "confirmed"]);
});

it.each(["review", "triage"] as const)(
  "retains a rejected %s draft receipt and requires an explicit new attempt",
  async (kind) => {
    const view = renderHook(() => useGitHubRepair(props()));
    if (kind === "triage") await loadAndSelect(() => view.result.current);
    boundary.client.sendAgentMessage.mockImplementationOnce(async (agentId, _text, options) => {
      throw new AgentMessageRejectedError(
        agentId,
        (options as { messageId: string }).messageId,
        "before-dispatch",
        "Client precheck refused",
      );
    });
    await act(async () => {
      await view.result.current.draftTask(kind);
    });
    expect(view.result.current.draft.draftTask).toMatchObject({
      messageId: "message-1",
      outcome: "rejected",
    });
    await act(async () => {
      await view.result.current.draftTask(kind);
    });
    expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
    act(() => view.result.current.prepareAnotherDraft());
    expect(view.result.current.draft.draftTask).toBeNull();
    expect(view.result.current.draft.draftTaskHistory).toMatchObject([
      { messageId: "message-1", outcome: "rejected" },
    ]);
    await act(async () => {
      await view.result.current.draftTask(kind);
    });
    expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(2);
  },
);

it.each(["repair", "review", "triage"] as const)(
  "lost acknowledgement of %s remains reserved; absent history and raw error strings never enable resend",
  async (kind) => {
    const view = renderHook(() => useGitHubRepair(props()));
    if (kind === "triage") await loadAndSelect(() => view.result.current);
    boundary.client.sendAgentMessage.mockRejectedValueOnce(
      new Error("CROSS_HOST_SAFE_SEND_UNSUPPORTED"),
    );
    await act(async () => {
      if (kind === "repair") await view.result.current.assign();
      else await view.result.current.draftTask(kind);
    });
    act(() => {
      view.result.current.confirmAssignment("message-1", "agent");
      view.result.current.prepareAnotherDraft();
    });
    await act(async () => {
      if (kind === "repair") await view.result.current.assign();
      else await view.result.current.draftTask(kind);
    });
    expect(boundary.client.sendAgentMessage).toHaveBeenCalledTimes(1);
    if (kind === "repair")
      expect(view.result.current.draft.records[feedbackId]).toMatchObject({
        status: "assigned",
        attempts: [{ delivery: "unknown" }],
      });
    else expect(view.result.current.draft.draftTask).toMatchObject({ outcome: "unknown" });
  },
);

it("records a delivered repair turn as a durable work item association", async () => {
  const calls: string[] = [];
  const tracking = {
    listWorkItems: async () => ({ items: [] }),
    linkWorkItem: async (_scope: unknown, input: { url: string }) => {
      calls.push(`link:${input.url}`);
      return { id: "item-1", revision: 1 };
    },
    recordWorkItemAssignment: async (_scope: unknown, input: { messageId: string }) => {
      calls.push(`assign:${input.messageId}`);
      return { id: "item-1", revision: 2 };
    },
    settleWorkItemDelivery: async (_scope: unknown, input: { delivery: string }) => {
      calls.push(`settle:${input.delivery}`);
      return { id: "item-1", revision: 3 };
    },
  };
  Object.assign(boundary.client, tracking);
  try {
    const view = renderHook(() => useGitHubRepair(props()));
    await act(async () => {
      await view.result.current.assign();
    });
    await vi.waitFor(() =>
      expect(calls).toEqual([
        "link:https://github.com/owner/repo/pull/42",
        "assign:message-1",
        "settle:confirmed",
      ]),
    );
    expect(view.result.current.draft.records[feedbackId]?.attempts.at(-1)).toMatchObject({
      delivery: "confirmed",
    });
  } finally {
    for (const name of Object.keys(tracking))
      delete (boundary.client as unknown as Record<string, unknown>)[name];
  }
});
