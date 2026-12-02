import { afterEach, expect, it, vi } from "vitest";
import type {
  SongConnectionAction,
  SongConnectionSnapshot,
  SongConnectionsRequest,
  SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import { createBotsConnectionsModel } from "./model";
const scope = { agentId: "agent", workspaceId: "workspace", dotId: "dot" };
const target = { ...scope, serverId: "computer" };
const models: ReturnType<typeof createBotsConnectionsModel>[] = [];
afterEach(() => {
  for (const model of models.splice(0)) model.setActive(false);
  vi.useRealTimers();
});
function snapshot(): SongConnectionSnapshot {
  return {
    target: scope,
    binding: { ...scope, pageBindingRevision: 1, revision: 1, managed: true },
    currentPageBindingRevision: 1,
    nativeMcpSuppressed: true,
    global: { enabled: true, revision: 1 },
    specialist: { enabled: true, revision: 1 },
    servers: [],
    actions: [],
    retiredThrough: 0,
  };
}
function action(): SongConnectionAction {
  return {
    id: "action",
    sequence: 1,
    digest: "a".repeat(64),
    target: scope,
    requestedBy: "agent",
    serverName: "mail",
    toolName: "send",
    status: "pending",
    createdAt: 1,
    expiresAt: 3600001,
    pageBindingRevision: 1,
    bindingRevision: 1,
    globalRevision: 1,
    specialistRevision: 1,
    catalogRevision: 2,
    configRevision: "b".repeat(64),
    requiresApproval: true,
    inputSchema: '{"type":"object"}',
    arguments: { text: "REVIEW_THIS" },
    decidedBy: null,
    result: null,
    code: null,
  };
}
async function ready(
  request: (serverId: string, request: SongConnectionsRequest) => Promise<SongConnectionsResult>,
) {
  const model = createBotsConnectionsModel(target, { request, isCurrent: () => true });
  models.push(model);
  model.setActive(true);
  await vi.waitFor(() => expect(model.getSnapshot().busy).toBe(false));
  return model;
}
it("rejects a response for another canonical workspace and retains no leaked records", async () => {
  const model = await ready(async () => ({
    type: "snapshot",
    snapshot: { ...snapshot(), target: { ...scope, workspaceId: "other" } },
  }));
  expect(model.getSnapshot()).toMatchObject({ snapshot: null, error: "SONG_CONNECTIONS_DENIED" });
});
it("drops late responses after leaving the exact target", async () => {
  let finish!: (result: SongConnectionsResult) => void;
  const model = createBotsConnectionsModel(target, {
    request: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    isCurrent: () => true,
  });
  models.push(model);
  model.setActive(true);
  model.setActive(false);
  finish({ type: "snapshot", snapshot: snapshot() });
  await Promise.resolve();
  await Promise.resolve();
  expect(model.getSnapshot().snapshot).toBeNull();
});
it("recovers a completed action after lost approval response without another execution request", async () => {
  const saved = action();
  let done = false;
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
      if (input.action === "decide_action") {
        done = true;
        throw new Error("offline after claim");
      }
      if (input.action === "read_action")
        return {
          type: "action",
          action: done
            ? {
                ...saved,
                status: "result",
                result: { text: "Actual response", isError: false, truncated: false },
              }
            : saved,
        };
      throw new Error("unexpected request");
    },
  );
  const model = await ready(request);
  await model.selectAction(saved.id);
  await model.execute({
    action: "decide_action",
    target: scope,
    actionId: saved.id,
    expectedDigest: saved.digest,
    decision: "approve",
  });
  expect(model.getSnapshot().pending).toMatchObject({
    actionId: saved.id,
    expectedDigest: saved.digest,
  });
  await model.retryDecision();
  expect(model.getSnapshot()).toMatchObject({
    pending: null,
    action: { status: "result", result: { text: "Actual response" } },
  });
  expect(request.mock.calls.filter(([, input]) => input.action === "decide_action")).toHaveLength(
    1,
  );
});
it("keeps Unknown terminal and clears pending recovery without replay", async () => {
  const saved = action();
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
      if (input.action === "read_action")
        return {
          type: "action",
          action: { ...saved, status: "unknown", code: "SONG_CONNECTIONS_UNKNOWN" },
        };
      throw new Error("network failure");
    },
  );
  const model = await ready(request);
  await model.execute({
    action: "decide_action",
    target: scope,
    actionId: saved.id,
    expectedDigest: saved.digest,
    decision: "approve",
  });
  await model.retryDecision();
  expect(model.getSnapshot()).toMatchObject({
    pending: null,
    action: { status: "unknown", result: null },
  });
  expect(request.mock.calls.filter(([, input]) => input.action === "decide_action")).toHaveLength(
    1,
  );
});
it("rejects an action ID substituted by an adapter and sends no arguments during approval", async () => {
  const saved = action();
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> =>
      input.action === "snapshot"
        ? { type: "snapshot", snapshot: snapshot() }
        : { type: "action", action: { ...saved, id: "substituted" } },
  );
  const model = await ready(request);
  await model.execute({
    action: "decide_action",
    target: scope,
    actionId: saved.id,
    expectedDigest: saved.digest,
    decision: "approve",
  });
  expect(model.getSnapshot().error).toBe("SONG_CONNECTIONS_DENIED");
  expect(request.mock.calls[1]?.[1]).toEqual({
    action: "decide_action",
    target: scope,
    actionId: saved.id,
    expectedDigest: saved.digest,
    decision: "approve",
  });
});

it("loads nothing before activation and pauses polling, selections and actions without clearing visited state", async () => {
  vi.useFakeTimers();
  const saved = action();
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
      if (input.action === "read_action") return { type: "action", action: saved };
      throw new Error("unexpected request");
    },
  );
  const model = createBotsConnectionsModel(target, { request, isCurrent: () => true });
  models.push(model);
  await model.refresh();
  await model.selectAction(saved.id);
  await vi.advanceTimersByTimeAsync(9000);
  expect(request).not.toHaveBeenCalled();
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  await model.selectAction(saved.id);
  model.setActive(false);
  const count = request.mock.calls.length;
  await model.selectAction("other");
  await model.selectServer("other");
  await model.refresh();
  await model.execute({
    action: "decide_action",
    target: scope,
    actionId: saved.id,
    expectedDigest: saved.digest,
    decision: "approve",
  });
  await vi.advanceTimersByTimeAsync(9000);
  expect(request).toHaveBeenCalledTimes(count);
  expect(model.getSnapshot()).toMatchObject({
    action: { id: saved.id },
    serverName: "",
    busy: false,
  });
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(request.mock.calls.slice(count).map(([, input]) => input.action)).toEqual([
    "snapshot",
    "read_action",
  ]);
  expect(model.getSnapshot().action?.id).toBe(saved.id);
});

it("refuses new loads and actions when the exact host goes offline even before its activity render", async () => {
  vi.useFakeTimers();
  let online = true;
  const request = vi.fn(
    async (): Promise<SongConnectionsResult> => ({
      type: "snapshot",
      snapshot: snapshot(),
    }),
  );
  const model = createBotsConnectionsModel(target, { request, isCurrent: () => online });
  models.push(model);
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  const count = request.mock.calls.length;
  online = false;
  await model.selectServer("other");
  await model.selectAction("other");
  await model.recoverHistory();
  await model.refresh();
  await model.execute({ action: "set_global", target: scope, expectedRevision: 1, enabled: true });
  await vi.advanceTimersByTimeAsync(9000);
  expect(request).toHaveBeenCalledTimes(count);
  expect(model.getSnapshot().snapshot).not.toBeNull();
  expect(model.getSnapshot()).toMatchObject({ serverName: "", action: null });
  model.setActive(false);
  online = true;
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(count + 1);
});

it("retains the exact in-flight decision while hidden and recovers a late saved result without replay", async () => {
  vi.useFakeTimers();
  let stored = action();
  let finish!: (value: SongConnectionsResult) => void;
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
      if (input.action === "read_action") return { type: "action", action: stored };
      if (input.action === "decide_action")
        return new Promise((resolve) => {
          finish = resolve;
        });
      throw new Error("unexpected request");
    },
  );
  const model = createBotsConnectionsModel(target, { request, isCurrent: () => true });
  models.push(model);
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  await model.selectAction(stored.id);
  const decision = {
    action: "decide_action" as const,
    target: scope,
    actionId: stored.id,
    expectedDigest: stored.digest,
    decision: "approve" as const,
  };
  const pending = model.execute(decision);
  model.setActive(false);
  expect(model.getSnapshot().pending).toEqual(decision);
  stored = {
    ...stored,
    status: "result",
    result: { text: "Saved while hidden", isError: false, truncated: false },
  };
  finish({ type: "action", action: stored });
  expect(await pending).toBeNull();
  expect(model.getSnapshot()).toMatchObject({ pending: decision, action: { status: "pending" } });
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(model.getSnapshot()).toMatchObject({
    pending: null,
    action: { status: "result", result: { text: "Saved while hidden" } },
  });
  expect(
    request.mock.calls
      .filter(([, input]) => input.action === "decide_action")
      .map(([, input]) => input),
  ).toEqual([decision]);
});

it("recovers an exact pending ID without a previous action response before a stale catalog can block it", async () => {
  vi.useFakeTimers();
  const saved = action();
  let stale = false;
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "snapshot") return { type: "snapshot", snapshot: snapshot() };
      if (input.action === "read_catalog" && !stale)
        return {
          type: "catalog",
          catalog: {
            serverName: "mail",
            revision: 2,
            configRevision: "b".repeat(64),
            enabled: true,
            partial: false,
            observedAt: 1,
            tools: [],
          },
        };
      if (input.action === "read_catalog") throw new Error("SONG_CONNECTIONS_CHANGED");
      if (input.action === "read_action")
        return {
          type: "action",
          action: { ...saved, status: "unknown", code: "SONG_CONNECTIONS_UNKNOWN" },
        };
      throw new Error("lost response");
    },
  );
  const model = createBotsConnectionsModel(target, { request, isCurrent: () => true });
  models.push(model);
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  await model.selectServer("mail");
  const decision = {
    action: "decide_action" as const,
    target: scope,
    actionId: saved.id,
    expectedDigest: saved.digest,
    decision: "approve" as const,
  };
  await model.execute(decision);
  expect(model.getSnapshot()).toMatchObject({ pending: decision, action: null });
  model.setActive(false);
  stale = true;
  const count = request.mock.calls.length;
  model.setActive(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(request.mock.calls.slice(count).map(([, input]) => input.action)).toEqual([
    "snapshot",
    "read_action",
    "read_catalog",
  ]);
  expect(model.getSnapshot()).toMatchObject({
    pending: null,
    action: { id: saved.id, status: "unknown" },
    error: "SONG_CONNECTIONS_CHANGED",
  });
  expect(request.mock.calls.filter(([, input]) => input.action === "decide_action")).toHaveLength(
    1,
  );
});

it("recovers and clears a fresh revoked target with exact metadata revisions despite denied snapshot access", async () => {
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "recover_binding")
        return {
          type: "binding-recovery",
          target: scope,
          cleanup: { bindingRevision: 8, pageBindingRevision: 3 },
        };
      if (input.action === "cleanup_binding") return { type: "unbound", target: scope };
      throw new Error("SONG_CONNECTIONS_DENIED");
    },
  );
  const model = await ready(request);
  expect(model.getSnapshot().snapshot).toBeNull();
  await model.recoverBinding();
  expect(model.getSnapshot().recovery?.cleanup).toEqual({
    bindingRevision: 8,
    pageBindingRevision: 3,
  });
  expect(request.mock.calls.some(([, input]) => input.action === "cleanup_binding")).toBe(false);
  await model.execute({
    action: "cleanup_binding",
    target: scope,
    expectedRevision: 8,
    expectedPageBindingRevision: 3,
  });
  expect(request.mock.calls.at(-1)?.[1]).toEqual({
    action: "cleanup_binding",
    target: scope,
    expectedRevision: 8,
    expectedPageBindingRevision: 3,
  });
  expect(model.getSnapshot().recovery?.cleanup).toBeNull();
  expect(model.getSnapshot().snapshot).toBeNull();
});

it("rejects foreign cleanup metadata and does not retry a cleanup after a regrant denial", async () => {
  let foreign = true;
  const request = vi.fn(
    async (_server: string, input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "recover_binding")
        return {
          type: "binding-recovery",
          target: foreign ? { ...scope, agentId: "other" } : scope,
          cleanup: { bindingRevision: 8, pageBindingRevision: 3 },
        };
      throw new Error(
        input.action === "cleanup_binding" ? "SONG_CONNECTIONS_CHANGED" : "SONG_CONNECTIONS_DENIED",
      );
    },
  );
  const model = await ready(request);
  await model.recoverBinding();
  expect(model.getSnapshot()).toMatchObject({ error: "SONG_CONNECTIONS_DENIED", recovery: null });
  foreign = false;
  await model.recoverBinding();
  await model.execute({
    action: "cleanup_binding",
    target: scope,
    expectedRevision: 8,
    expectedPageBindingRevision: 3,
  });
  expect(model.getSnapshot().error).toBe("SONG_CONNECTIONS_CHANGED");
  model.setActive(false);
  model.setActive(true);
  await vi.waitFor(() => expect(model.getSnapshot().busy).toBe(false));
  expect(request.mock.calls.filter(([, input]) => input.action === "cleanup_binding")).toHaveLength(
    1,
  );
});
