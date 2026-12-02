import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { buildTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode as PromptTaskModeId } from "@getpaseo/protocol/task-mode";
import { mountSharedQueue } from "./index";
import { isStagingFailed, useSharedQueueStore } from "../store";

const local = vi.hoisted(() => ({
  queuedMessages: new Map<
    string,
    Array<{ id: string; text: string; attachments: unknown[]; taskMode?: PromptTaskModeId }>
  >([["agent", [{ id: "request", text: "draft", attachments: [] as unknown[] }]]]),
  unsubscribe: vi.fn(),
  setQueuedMessages: vi.fn(),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({
      sessions: { host: { queuedMessages: local.queuedMessages } },
      setQueuedMessages: local.setQueuedMessages,
    }),
    subscribe: () => local.unsubscribe,
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  local.queuedMessages = new Map([
    ["agent", [{ id: "request", text: "draft", attachments: [] as unknown[] }]],
  ]);
  local.setQueuedMessages.mockImplementation((_host, queue) => {
    local.queuedMessages = queue;
  });
});

afterEach(() => {
  vi.useRealTimers();
  useSharedQueueStore.setState({ hosts: {} });
});

it.each([undefined, "agent", "plan", "debug", "multitask", "ask", "manager"] as const)(
  "delivers %s mode through publication and attachment staging without rewriting or double-framing the local request",
  async (taskMode) => {
    const text = "  Inspect the startup path\n\nKeep this trailing whitespace.  ";
    const item = {
      id: "request",
      text,
      taskMode,
      attachments: [
        { kind: "workspace_file", path: "src/index.ts", selection: { kind: "whole_file" } },
      ],
    };
    local.queuedMessages = new Map([["agent", [item]]]);
    const client = {
      listSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
      publishSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
      stageSharedQueueItem: vi.fn().mockResolvedValue({ accepted: true, error: null }),
      on: vi.fn().mockReturnValue(() => {}),
      subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
      getLastServerInfoMessage: vi.fn().mockReturnValue({
        features: { sharedPendingQueue: true, sharedPendingQueueAttachments: true },
      }),
    };
    const prepareStage = vi.fn().mockResolvedValue({
      images: [],
      attachments: [{ type: "text", mimeType: "text/plain", text: "src/index.ts" }],
    });
    const dispose = mountSharedQueue({
      client,
      serverId: "host",
      sourceId: Promise.resolve("phone-id"),
      sourceLabel: "Phone",
      prepareStage,
    });
    try {
      const status = client.subscribeConnectionStatus.mock.calls[0][0];
      status({ status: "connected" });
      await vi.waitFor(() => expect(client.stageSharedQueueItem).toHaveBeenCalledOnce());

      const expectedText = buildTaskModePrompt({ mode: taskMode ?? "agent", text });
      expect(client.publishSharedQueue).toHaveBeenCalledWith(
        "agent",
        "Phone",
        [
          {
            id: "request",
            text: expectedText,
            attachmentCount: 1,
            ...(taskMode ? { taskMode } : {}),
          },
        ],
        "phone-id",
      );
      expect(client.stageSharedQueueItem).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: "request",
          text: expectedText,
          ...(taskMode ? { taskMode } : {}),
        }),
      );
      expect(prepareStage).toHaveBeenCalledWith(item, "agent");
      expect(local.queuedMessages.get("agent")?.[0]).toBe(item);
      expect(item.text).toBe(text);
      if (!taskMode || taskMode === "agent") expect(expectedText).toBe(text);
      else expect(expectedText).toBe(buildTaskModePrompt({ mode: taskMode, text }));

      status({ status: "disconnected" });
      status({ status: "connected" });
      await vi.waitFor(() => expect(client.publishSharedQueue).toHaveBeenCalledTimes(2));
      expect(client.publishSharedQueue.mock.calls[1][2]).toEqual([
        {
          id: "request",
          text: expectedText,
          attachmentCount: 1,
          ...(taskMode ? { taskMode } : {}),
        },
      ]);
      expect(client.stageSharedQueueItem).toHaveBeenCalledOnce();
      expect(item.text).toBe(text);
    } finally {
      dispose();
    }
  },
);

it("uses merge on a capable host and explicitly cancels only a locally removed request", async () => {
  const first = {
    id: "request",
    text: "draft",
    attachmentCount: 0,
    sourceId: "phone-id",
    sourceLabel: "Phone",
    agentId: "agent",
    workspaceId: "workspace",
    agentLabel: "Conversation",
    order: 1,
    online: true,
  };
  const other = { ...first, id: "other", sourceId: "laptop", sourceLabel: "Laptop", order: 2 };
  const client = {
    listSharedQueue: vi.fn().mockResolvedValue({ entries: [first, other], revision: 2 }),
    publishSharedQueue: vi.fn().mockResolvedValue({ entries: [first, other], revision: 2 }),
    cancelSharedQueue: vi.fn().mockResolvedValue({
      entries: [other],
      retired: [{ sourceId: "phone-id", agentId: "agent", id: "request" }],
      revision: 3,
    }),
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({
      features: { sharedPendingQueue: true, sharedPendingQueueMerge: true },
    }),
  };
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceLabel: "Phone",
    sourceId: Promise.resolve("phone-id"),
  });
  try {
    const status = client.subscribeConnectionStatus.mock.calls[0][0];
    status({ status: "connected" });
    await vi.waitFor(() => expect(client.publishSharedQueue).toHaveBeenCalledOnce());
    expect(client.publishSharedQueue).toHaveBeenCalledWith(
      "agent",
      "Phone",
      [{ id: "request", text: "draft", attachmentCount: 0 }],
      "phone-id",
      "merge",
    );
    expect(useSharedQueueStore.getState().hosts.host?.entries).toEqual([first, other]);
    local.queuedMessages = new Map();
    status({ status: "disconnected" });
    status({ status: "connected" });
    await vi.waitFor(() => expect(client.cancelSharedQueue).toHaveBeenCalledOnce());
    expect(client.cancelSharedQueue).toHaveBeenCalledWith("phone-id", "agent", "request");
    expect(client.publishSharedQueue).toHaveBeenCalledOnce();
    expect(useSharedQueueStore.getState().hosts.host?.entries).toEqual([other]);
  } finally {
    dispose();
  }
});

it("disposal prevents a delayed publish from restoring host queue state and removes subscriptions", async () => {
  vi.useFakeTimers();
  const snapshot = { entries: [], revision: 1 };
  let complete: (value: typeof snapshot) => void = () => {};
  const pending = new Promise<typeof snapshot>((resolve) => {
    complete = resolve;
  });
  const unlisten = vi.fn();
  const unstatus = vi.fn();
  const client = {
    listSharedQueue: vi.fn().mockResolvedValue(snapshot),
    publishSharedQueue: vi.fn().mockReturnValue(pending),
    on: vi.fn().mockReturnValue(unlisten),
    subscribeConnectionStatus: vi.fn().mockReturnValue(unstatus),
    getLastServerInfoMessage: vi.fn().mockReturnValue({ features: { sharedPendingQueue: true } }),
  };
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceLabel: "Phone",
    sourceId: Promise.resolve("phone-id"),
  });
  client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
  await vi.waitFor(() => expect(client.publishSharedQueue).toHaveBeenCalledOnce());
  expect(client.publishSharedQueue).toHaveBeenCalledWith(
    "agent",
    "Phone",
    [{ id: "request", text: "draft", attachmentCount: 0 }],
    "phone-id",
  );
  dispose();
  complete(snapshot);
  await pending;
  await Promise.resolve();
  expect(useSharedQueueStore.getState().hosts.host).toBeUndefined();
  expect(unlisten).toHaveBeenCalledOnce();
  expect(unstatus).toHaveBeenCalledOnce();
  expect(local.unsubscribe).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});

it("retains the stable publisher identity through list responses and reconnects, even with no local items", async () => {
  local.queuedMessages = new Map();
  const client = {
    listSharedQueue: vi
      .fn()
      .mockResolvedValue({ entries: [], revision: 1, sourceId: "session-only" }),
    publishSharedQueue: vi.fn(),
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({ features: { sharedPendingQueue: true } }),
  };
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("stable-mac"),
    sourceLabel: Promise.resolve("Robinsons-Macbook-Air"),
  });
  try {
    const status = client.subscribeConnectionStatus.mock.calls[0][0];
    for (let attempt = 0; attempt < 2; attempt++) {
      status({ status: "connected" });
      await vi.waitFor(() =>
        expect(useSharedQueueStore.getState().hosts.host?.status).toBe("synced"),
      );
      expect(useSharedQueueStore.getState().hosts.host).toMatchObject({
        sourceId: "stable-mac",
        sourceLabel: "Robinsons-Macbook-Air",
      });
      status({ status: "disconnected" });
    }
    expect(client.publishSharedQueue).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("publishes a later sender rename while keeping the stable publisher identity", async () => {
  let senderName = "Robinson's PC";
  const client = {
    listSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    publishSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 2 }),
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({ features: { sharedPendingQueue: true } }),
  };
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("stable-pc"),
    sourceLabel: async () => senderName,
  });
  try {
    const status = client.subscribeConnectionStatus.mock.calls[0][0];
    status({ status: "connected" });
    await vi.waitFor(() => expect(client.publishSharedQueue).toHaveBeenCalledTimes(1));
    expect(client.publishSharedQueue.mock.calls[0][1]).toBe("Robinson's PC");
    senderName = "Studio computer";
    status({ status: "disconnected" });
    status({ status: "connected" });
    await vi.waitFor(() => expect(client.publishSharedQueue).toHaveBeenCalledTimes(2));
    expect(client.publishSharedQueue.mock.calls[1][1]).toBe("Studio computer");
    expect(client.publishSharedQueue.mock.calls[1][3]).toBe("stable-pc");
  } finally {
    dispose();
  }
});

it("removes host-retired local requests before publishing after reconnect", async () => {
  const client = {
    listSharedQueue: vi.fn().mockResolvedValue({
      entries: [],
      revision: 1,
      sourceId: "session-only",
      retired: [{ sourceId: "phone-id", agentId: "agent", id: "request" }],
    }),
    publishSharedQueue: vi.fn(),
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({ features: { sharedPendingQueue: true } }),
  };
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("phone-id"),
    sourceLabel: "Phone",
  });
  try {
    client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
    await vi.waitFor(() =>
      expect(useSharedQueueStore.getState().hosts.host?.status).toBe("synced"),
    );
    expect(local.queuedMessages.size).toBe(0);
    expect(client.publishSharedQueue).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("notifies reconnect recovery only after reconciling retirements and ignores an old connection's completion", async () => {
  let finishOld!: (value: unknown) => void;
  const oldList = new Promise((resolve) => {
    finishOld = resolve;
  });
  const snapshot = {
    entries: [],
    revision: 2,
    retired: [{ sourceId: "phone-id", agentId: "agent", id: "request" }],
  };
  const client = {
    listSharedQueue: vi.fn().mockReturnValueOnce(oldList).mockResolvedValue(snapshot),
    publishSharedQueue: vi.fn(),
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({ features: { sharedPendingQueue: true } }),
  };
  const ready = vi.fn(() => {
    expect(local.queuedMessages.size).toBe(0);
    expect(useSharedQueueStore.getState().hosts.host.status).toBe("synced");
  });
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("phone-id"),
    sourceLabel: "Phone",
    onSynchronized: ready,
  });
  try {
    const status = client.subscribeConnectionStatus.mock.calls[0][0];
    status({ status: "connected" });
    await vi.waitFor(() => expect(client.listSharedQueue).toHaveBeenCalledOnce());
    status({ status: "disconnected" });
    status({ status: "connected" });
    finishOld({ entries: [], revision: 1 });
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    expect(client.listSharedQueue).toHaveBeenCalledTimes(2);
    expect(client.publishSharedQueue).not.toHaveBeenCalled();
    status({ status: "disconnected" });
    expect(ready).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});

it("stages a queued item's attachments when the host can deliver them offline", async () => {
  const attachment = {
    kind: "workspace_file",
    path: "src/index.ts",
    selection: { kind: "whole_file" },
  };
  local.queuedMessages = new Map([
    ["agent", [{ id: "request", text: "draft", attachments: [attachment] }]],
  ]);
  const client = {
    listSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    publishSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    stageSharedQueueItem: vi.fn().mockResolvedValue({ accepted: true, error: null }),
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({
      features: { sharedPendingQueue: true, sharedPendingQueueAttachments: true },
    }),
  };
  const prepareStage = vi.fn().mockResolvedValue({
    images: [],
    attachments: [{ type: "text", mimeType: "text/plain", text: "src/index.ts" }],
  });
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("phone-id"),
    sourceLabel: "Phone",
    prepareStage,
  });
  try {
    client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
    await vi.waitFor(() => expect(client.stageSharedQueueItem).toHaveBeenCalledOnce());
    expect(prepareStage).toHaveBeenCalledWith(expect.objectContaining({ id: "request" }), "agent");
    expect(client.stageSharedQueueItem).toHaveBeenCalledWith(
      expect.objectContaining({
        agentId: "agent",
        itemId: "request",
        sourceId: "phone-id",
        sourceLabel: "Phone",
        attachments: [{ type: "text", mimeType: "text/plain", text: "src/index.ts" }],
      }),
    );
  } finally {
    dispose();
  }
});

it("invokes the stage method with its client receiver so attachments are not silently dropped", async () => {
  const attachment = {
    kind: "workspace_file",
    path: "src/index.ts",
    selection: { kind: "whole_file" },
  };
  local.queuedMessages = new Map([
    ["agent", [{ id: "request", text: "draft", attachments: [attachment] }]],
  ]);
  // Mirrors DaemonClient.stageSharedQueueItem, which calls this.sendCorrelatedSessionRequest.
  // A detached invocation (const stage = client.stageSharedQueueItem; stage(...)) throws.
  const sent = vi.fn().mockResolvedValue({ accepted: true, error: null });
  const client = {
    listSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    publishSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    sent,
    async stageSharedQueueItem(payload: unknown) {
      return this.sent(payload);
    },
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({
      features: { sharedPendingQueue: true, sharedPendingQueueAttachments: true },
    }),
  };
  const prepareStage = vi.fn().mockResolvedValue({
    images: [],
    attachments: [{ type: "text", mimeType: "text/plain", text: "src/index.ts" }],
  });
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("phone-id"),
    sourceLabel: "Phone",
    prepareStage,
  });
  try {
    client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
    await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce());
    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ agentId: "agent", itemId: "request", sourceId: "phone-id" }),
    );
  } finally {
    dispose();
  }
});

it.each(["removed", "replaced"] as const)(
  "does not stage a local item %s while its payload was being prepared",
  async (change) => {
    const attachment = {
      kind: "workspace_file",
      path: "src/index.ts",
      selection: { kind: "whole_file" },
    };
    local.queuedMessages = new Map([
      ["agent", [{ id: "request", text: "draft", attachments: [attachment] }]],
    ]);
    let release: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    const client = {
      listSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
      publishSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
      stageSharedQueueItem: vi.fn().mockResolvedValue({ accepted: true, error: null }),
      on: vi.fn().mockReturnValue(() => {}),
      subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
      getLastServerInfoMessage: vi.fn().mockReturnValue({
        features: { sharedPendingQueue: true, sharedPendingQueueAttachments: true },
      }),
    };
    const prepareStage = vi.fn().mockReturnValue(pending);
    const dispose = mountSharedQueue({
      client,
      serverId: "host",
      sourceId: Promise.resolve("phone-id"),
      sourceLabel: "Phone",
      prepareStage,
    });
    try {
      client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
      await vi.waitFor(() => expect(prepareStage).toHaveBeenCalledOnce());
      local.queuedMessages =
        change === "removed"
          ? new Map()
          : new Map([
              [
                "agent",
                [
                  {
                    id: "request",
                    text: "updated",
                    taskMode: "manager",
                    attachments: [attachment],
                  },
                ],
              ],
            ]);
      release({ images: [], attachments: [{ type: "text", mimeType: "text/plain", text: "x" }] });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(client.stageSharedQueueItem).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  },
);

it("does not stage when the host lacks the staging capability", async () => {
  local.queuedMessages = new Map([
    [
      "agent",
      [
        {
          id: "request",
          text: "draft",
          attachments: [
            { kind: "workspace_file", path: "src/index.ts", selection: { kind: "whole_file" } },
          ],
        },
      ],
    ],
  ]);
  const client = {
    listSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    publishSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    stageSharedQueueItem: vi.fn().mockResolvedValue({ accepted: true, error: null }),
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({ features: { sharedPendingQueue: true } }),
  };
  const prepareStage = vi.fn();
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("phone-id"),
    sourceLabel: "Phone",
    prepareStage,
  });
  try {
    client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
    await vi.waitFor(() =>
      expect(useSharedQueueStore.getState().hosts.host?.status).toBe("synced"),
    );
    expect(prepareStage).not.toHaveBeenCalled();
    expect(client.stageSharedQueueItem).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

function stagingClient(stage: ReturnType<typeof vi.fn>) {
  return {
    listSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    publishSharedQueue: vi.fn().mockResolvedValue({ entries: [], revision: 1 }),
    stageSharedQueueItem: stage as unknown as DaemonClient["stageSharedQueueItem"],
    on: vi.fn().mockReturnValue(() => {}),
    subscribeConnectionStatus: vi.fn().mockReturnValue(() => {}),
    getLastServerInfoMessage: vi.fn().mockReturnValue({
      features: { sharedPendingQueue: true, sharedPendingQueueAttachments: true },
    }),
  };
}

const queuedScreenshot = {
  id: "request",
  text: "look at this",
  attachments: [{ kind: "workspace_file", path: "shot.png", selection: { kind: "whole_file" } }],
};

it("retries a failed screenshot staging quickly, then stops blocking delivery", async () => {
  vi.useFakeTimers();
  local.queuedMessages = new Map([["agent", [queuedScreenshot]]]);
  const stage = vi.fn().mockRejectedValue(new Error("host unavailable"));
  const client = stagingClient(stage);
  const onSynchronized = vi.fn();
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("phone-id"),
    sourceLabel: "Phone",
    prepareStage: vi.fn().mockResolvedValue({ images: [], attachments: [] }),
    onSynchronized,
  });
  try {
    client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
    await vi.advanceTimersByTimeAsync(0);
    expect(stage).toHaveBeenCalledTimes(1);
    expect(isStagingFailed("host", "agent", "request")).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(stage).toHaveBeenCalledTimes(2);
    expect(isStagingFailed("host", "agent", "request")).toBe(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(stage).toHaveBeenCalledTimes(3);
    expect(isStagingFailed("host", "agent", "request")).toBe(true);
    // The dispatcher is told to re-evaluate once staging gives up.
    expect(onSynchronized).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(stage).toHaveBeenCalledTimes(3);
  } finally {
    dispose();
  }
  expect(isStagingFailed("host", "agent", "request")).toBe(false);
});

it("stops waiting immediately when the screenshot payload cannot be prepared", async () => {
  local.queuedMessages = new Map([["agent", [queuedScreenshot]]]);
  const stage = vi.fn().mockResolvedValue({ accepted: true, error: null });
  const client = stagingClient(stage);
  const dispose = mountSharedQueue({
    client,
    serverId: "host",
    sourceId: Promise.resolve("phone-id"),
    sourceLabel: "Phone",
    prepareStage: vi.fn().mockResolvedValue(null),
  });
  try {
    client.subscribeConnectionStatus.mock.calls[0][0]({ status: "connected" });
    await vi.waitFor(() => expect(isStagingFailed("host", "agent", "request")).toBe(true));
    expect(stage).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});
