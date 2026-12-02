import { expect, test, vi } from "vitest";
import { z } from "zod";
import {
  SongConnectionActionSchema,
  SongConnectionCatalogSchema,
  SongConnectionContentResultSchema,
  SongConnectionSnapshotSchema,
  type SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import { createBotsSessionHandler, type BotsSessionServices } from "./index.js";

// The previous receiver uses strict objects, including these nested V1 shapes.
const oldContent = SongConnectionContentResultSchema.omit({ incomplete: true, contentKinds: true });
const oldAction = SongConnectionActionSchema.omit({
  resourceUri: true,
  monitorEffect: true,
  kind: true,
  answers: true,
  standing: true,
}).extend({ result: oldContent.nullable() });
const oldCatalog = SongConnectionCatalogSchema.omit({ resources: true });
const oldServer = SongConnectionSnapshotSchema.shape.servers.element.omit({
  resourceCount: true,
  capabilities: true,
});
const oldSnapshot = SongConnectionSnapshotSchema.extend({ servers: z.array(oldServer).max(128) });
const target = { dotId: "dot", agentId: "agent", workspaceId: "workspace" };
const digest = "a".repeat(64);

const catalog = {
  type: "catalog",
  catalog: {
    serverName: "mail",
    revision: 1,
    configRevision: digest,
    observedAt: 1,
    enabled: true,
    partial: false,
    tools: [],
    resources: [{ uri: "mail://inbox", name: "Inbox", enabled: true }],
  },
} satisfies SongConnectionsResult;
const snapshot = {
  type: "snapshot",
  snapshot: {
    target,
    binding: null,
    currentPageBindingRevision: 1,
    nativeMcpSuppressed: true,
    global: { enabled: true, revision: 1 },
    specialist: { enabled: true, revision: 1 },
    servers: [
      {
        name: "mail",
        transport: "http",
        supported: true,
        enabled: true,
        configRevision: digest,
        catalogRevision: 1,
        toolCount: 0,
        resourceCount: 1,
        stale: false,
        capabilities: {
          status: "supported",
          auth: "registered-headers",
          tools: false,
          resources: true,
          structuredContent: true,
          resourceTemplates: false,
          subscriptions: false,
          oauth: false,
          scope: "exact-operation",
          code: null,
        },
      },
    ],
    actions: [],
    retiredThrough: 0,
  },
} satisfies SongConnectionsResult;
const action = {
  type: "action",
  action: {
    id: "action",
    sequence: 1,
    digest,
    serverName: "mail",
    toolName: "read",
    status: "result",
    createdAt: 1,
    expiresAt: 100,
    target,
    requestedBy: "owner",
    pageBindingRevision: 1,
    bindingRevision: 1,
    globalRevision: 1,
    specialistRevision: 1,
    catalogRevision: 1,
    configRevision: digest,
    requiresApproval: true,
    inputSchema: "{}",
    arguments: {},
    resourceUri: "mail://inbox",
    monitorEffect: {
      responsibilityId: "responsibility",
      revision: 1,
      wakeId: "wake",
      sequence: 1,
      sourceSeal: digest,
    },
    decidedBy: "owner",
    result: {
      text: "Visible text",
      isError: false,
      truncated: false,
      incomplete: true,
      contentKinds: ["text", "image"],
    },
    code: null,
  },
} satisfies SongConnectionsResult;

test.each([catalog, snapshot, action])(
  "strict previous Connections receiver accepts projected $type responses",
  async (result) => {
    const execute = vi.fn(async () => result);
    const assertDelivery = vi.fn(async () => {});
    const emit = vi.fn();
    const handler = createBotsSessionHandler({
      services: { connections: { execute, assertDelivery } } as unknown as BotsSessionServices,
      ownerAllowed: () => true,
      supports: () => false,
      callerId: () => "owner-device",
      authorizeAgent: async () => true,
      signal: () => new AbortController().signal,
      emit,
    });
    await handler.dispatch({
      type: "song.connections.request",
      requestId: "request",
      request: { action: "snapshot", target },
    });
    expect(execute).toHaveBeenCalledOnce();
    expect(assertDelivery).toHaveBeenCalledOnce();
    const outgoing = emit.mock.calls[0]![0].payload.result as SongConnectionsResult;
    if (outgoing.type === "catalog") {
      expect(oldCatalog.parse(outgoing.catalog).tools).toEqual(
        result.type === "catalog" ? result.catalog.tools : [],
      );
      expect(outgoing.catalog).not.toHaveProperty("resources");
    } else if (outgoing.type === "snapshot") {
      expect(oldSnapshot.parse(outgoing.snapshot).target).toEqual(target);
      expect(outgoing.snapshot.servers[0]).not.toHaveProperty("capabilities");
    } else if (outgoing.type === "action") {
      expect(oldAction.parse(outgoing.action).result).toEqual({
        text: "Visible text",
        isError: false,
        truncated: true,
      });
      expect(outgoing.action).not.toHaveProperty("monitorEffect");
    } else throw new Error("Unexpected response type");
  },
);

test("negotiated Connections response retains resource and incomplete-result semantics", async () => {
  const emit = vi.fn();
  const handler = createBotsSessionHandler({
    services: {
      connections: { execute: async () => action, assertDelivery: async () => {} },
    } as unknown as BotsSessionServices,
    ownerAllowed: () => true,
    supports: () => true,
    callerId: () => "owner-device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit,
  });
  await handler.dispatch({
    type: "song.connections.request",
    requestId: "request",
    request: { action: "snapshot", target },
  });
  expect(emit).toHaveBeenCalledWith({
    type: "song.connections.response",
    payload: { requestId: "request", result: action, error: null },
  });
});

test("previous Connections peers cannot dispatch a new source operation", async () => {
  const execute = vi.fn();
  const handler = createBotsSessionHandler({
    services: { connections: { execute } } as unknown as BotsSessionServices,
    ownerAllowed: () => true,
    supports: () => false,
    callerId: () => "owner-device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit: vi.fn(),
  });
  await expect(
    handler.dispatch({
      type: "song.connections.request",
      requestId: "request",
      request: {
        action: "prepare_resource",
        target,
        serverName: "mail",
        uri: "mail://inbox",
        expectedCatalogRevision: 1,
        expectedConfigRevision: digest,
      },
    }),
  ).rejects.toThrow("SONG_CONNECTIONS_UNSUPPORTED");
  expect(execute).not.toHaveBeenCalled();
});

const { resourceUri: _resourceUri, monitorEffect: _monitorEffect, ...heldBase } = action.action;
const held = {
  type: "action",
  action: {
    ...heldBase,
    status: "pending",
    toolName: "send_email",
    result: null,
    kind: "send",
    answers: ["once", "conversation", "always"],
  },
} as unknown as SongConnectionsResult;

function handlerFor(options: {
  result?: SongConnectionsResult;
  owner?: boolean;
  approvalAnswers: boolean;
  execute?: ReturnType<typeof vi.fn>;
  emit?: ReturnType<typeof vi.fn>;
}) {
  return createBotsSessionHandler({
    services: {
      connections: {
        execute: options.execute ?? (async () => options.result ?? held),
        assertDelivery: async () => {},
      },
    } as unknown as BotsSessionServices,
    ownerAllowed: () => options.owner ?? true,
    supports: (feature) => (feature === "songApprovalAnswers" ? options.approvalAnswers : true),
    callerId: () => "owner-device",
    authorizeAgent: async () => true,
    signal: () => new AbortController().signal,
    emit: options.emit ?? vi.fn(),
  });
}
const decide = (answer?: "once" | "conversation" | "always") =>
  ({
    type: "song.connections.request",
    requestId: "request",
    request: {
      action: "decide_action",
      target,
      actionId: "action",
      expectedDigest: digest,
      decision: "approve",
      ...(answer ? { answer } : {}),
    },
  }) as const;

test("a client without songApprovalAnswers receives a held action without the new fields", async () => {
  const emit = vi.fn();
  await handlerFor({ approvalAnswers: false, emit }).dispatch(decide());
  const outgoing = emit.mock.calls[0]![0].payload.result as SongConnectionsResult;
  if (outgoing.type !== "action") throw new Error("not an action");
  for (const key of ["kind", "answers", "standing"])
    expect(outgoing.action).not.toHaveProperty(key);
  const parsed = oldAction.safeParse(outgoing.action);
  expect(parsed.error?.issues).toBeUndefined();
});

test("a client with songApprovalAnswers receives kind and answers", async () => {
  const emit = vi.fn();
  await handlerFor({ approvalAnswers: true, emit }).dispatch(decide());
  const outgoing = emit.mock.calls[0]![0].payload.result as SongConnectionsResult;
  if (outgoing.type !== "action") throw new Error("not an action");
  expect(outgoing.action).toMatchObject({
    kind: "send",
    answers: ["once", "conversation", "always"],
  });
});

test("an answer from a client that did not advertise songApprovalAnswers is refused unexecuted", async () => {
  const execute = vi.fn();
  await expect(
    handlerFor({ approvalAnswers: false, execute }).dispatch(decide("always")),
  ).rejects.toThrow("SONG_CONNECTIONS_UNSUPPORTED");
  expect(execute).not.toHaveBeenCalled();
});

test("a Viewer cannot answer or create a standing answer: the service is never reached", async () => {
  const execute = vi.fn();
  for (const answer of [undefined, "once", "conversation", "always"] as const)
    await expect(
      handlerFor({ approvalAnswers: true, owner: false, execute }).dispatch(decide(answer)),
    ).rejects.toThrow("SONG_CONNECTIONS_DENIED");
  expect(execute).not.toHaveBeenCalled();
});

const standingSnapshot = {
  type: "snapshot",
  snapshot: {
    target,
    binding: null,
    currentPageBindingRevision: 0,
    nativeMcpSuppressed: true,
    global: { enabled: true, revision: 0 },
    specialist: { enabled: true, revision: 0 },
    servers: [],
    actions: [],
    retiredThrough: 0,
    standing: {
      entries: [
        {
          id: "s1",
          scope: "always",
          serverName: "mail",
          toolName: "send",
          kind: "send",
          createdAt: 1,
        },
      ],
    },
  },
} as unknown as SongConnectionsResult;
const revoke = {
  type: "song.connections.request",
  requestId: "request",
  request: { action: "revoke_standing", target, standingId: "s1" },
} as const;
const snapshotRequest = {
  type: "song.connections.request",
  requestId: "request",
  request: { action: "snapshot", target },
} as const;

test("standing answers reach only a client that advertised songApprovalAnswers", async () => {
  const capable = vi.fn();
  await handlerFor({ approvalAnswers: true, result: standingSnapshot, emit: capable }).dispatch(
    snapshotRequest,
  );
  const withIt = capable.mock.calls[0]![0].payload.result as SongConnectionsResult;
  expect(withIt.type === "snapshot" && withIt.snapshot.standing?.entries).toHaveLength(1);
  const older = vi.fn();
  await handlerFor({ approvalAnswers: false, result: standingSnapshot, emit: older }).dispatch(
    snapshotRequest,
  );
  const without = older.mock.calls[0]![0].payload.result as SongConnectionsResult;
  expect(without.type === "snapshot" && without.snapshot).not.toHaveProperty("standing");
});

test("turning a standing answer off is refused unexecuted for an older client and for a Viewer", async () => {
  const execute = vi.fn();
  await expect(
    handlerFor({ approvalAnswers: false, execute }).dispatch(revoke),
  ).rejects.toThrow("SONG_CONNECTIONS_UNSUPPORTED");
  await expect(
    handlerFor({ approvalAnswers: true, owner: false, execute }).dispatch(revoke),
  ).rejects.toThrow("SONG_CONNECTIONS_DENIED");
  expect(execute).not.toHaveBeenCalled();
});
