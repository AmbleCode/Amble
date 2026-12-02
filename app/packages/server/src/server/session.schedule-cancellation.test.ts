import { expect, test, vi } from "vitest";
import pino from "pino";
import { Session } from "./session.js";
import { SessionAuthorization, type DaemonPermission } from "./authorization/index.js";
import { ScheduleSession } from "./session/schedule/schedule-session.js";
import { createStub } from "./test-utils/class-mocks.js";
import type { SessionOutboundMessage } from "./messages.js";
import type {
  AuthorizeScheduleRunCancellation,
  ScheduleRunCancellationResult,
  ScheduleService,
} from "./schedule/service.js";

const request = {
  type: "schedule/cancel-run",
  requestId: "request",
  scheduleId: "schedule",
  runId: "run",
} as const;
const scope = { scheduleId: "schedule", runId: "run", agentId: "agent", workspaceId: "workspace" };
function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  type Owner =
    | { kind: "device"; principalId: string }
    | { kind: "daemon"; daemonId: string; executionId: string };
  const permissions: DaemonPermission[] = ["daemon.manage", "automation.manage"];
  let allowed = true;
  const agent = {
    id: "agent",
    workspaceId: "workspace",
    internal: false,
    owner: { kind: "device", principalId: "owner-A" } as Owner,
  };
  const record = { ...agent, archivedAt: null as string | null };
  const stored = vi.fn(async (_id: string) => record);
  const workspace = vi.fn(async (_id: string) => ({
    workspaceId: "workspace",
    projectId: "project",
    archivedAt: null as string | null,
  }));
  const project = vi.fn(async (_id: string) => ({
    projectId: "project",
    archivedAt: null as string | null,
  }));
  const initialize = vi.fn(async () => {
    throw new Error("Native loading is forbidden");
  });
  const manager = {
    supportsExpectedRunCancellationAdmission: true,
    getAgent: vi.fn((_id: string) => agent),
    resumeAgentFromPersistence: initialize,
    loadStoredAgentHistory: initialize,
  };
  const controller = new AbortController();
  const emitted: SessionOutboundMessage[] = [];
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    isCleanedUp: false,
    isRemote: true,
    viewerDesktop: false,
    developerPolicy: undefined,
    principalId: "requester-A",
    sessionId: "session-A",
    agentManager: manager,
    agentStorage: { get: stored },
    workspaceRegistry: { get: workspace },
    projectRegistry: { get: project },
    authorization: new SessionAuthorization(permissions),
    revalidatePrincipal: (_id: string) => (allowed ? { permissions, developer: undefined } : null),
    delivery: { requestSignal: controller.signal },
  });
  const cancel = vi.fn(
    async (
      _input: { id: string; runId: string },
      authorize?: AuthorizeScheduleRunCancellation,
    ): Promise<ScheduleRunCancellationResult> => {
      if (!authorize) throw new Error("Missing trusted requester");
      (await authorize(scope)).assertCurrent();
      return { status: "settled" };
    },
  );
  const scheduleSession = new ScheduleSession({
    host: { emit: (message) => emitted.push(message) },
    scheduleService: createStub<ScheduleService>({ cancelRun: cancel }),
    logger: pino({ level: "silent" }),
    captureRunCancellation: () => session["captureScheduleRunCancellation"](),
  });
  Object.assign(session, { scheduleSession });
  return {
    session,
    manager,
    agent,
    record,
    stored,
    workspace,
    project,
    initialize,
    emitted,
    cancel,
    controller,
    revoke: () => {
      allowed = false;
    },
    dispatch: () => session["dispatchScheduleMessage"](request),
  };
}

test("actual Session dispatch supplies per-request authority and echoes exact IDs without provider loading", async () => {
  const f = fixture();
  expect(f.session.allowsScheduleRunCancellation()).toBe(true);
  await f.dispatch();
  expect(f.cancel).toHaveBeenCalledWith({ id: "schedule", runId: "run" }, expect.any(Function));
  expect(f.emitted).toEqual([
    {
      type: "schedule/cancel-run/response",
      payload: {
        requestId: "request",
        scheduleId: "schedule",
        runId: "run",
        status: "settled",
        error: null,
      },
    },
  ]);
  expect(f.initialize).not.toHaveBeenCalled();
});

test.each([
  "cleanup",
  "viewer",
  "automation",
  "live-automation",
  "owner",
  "principal",
  "marker",
] as const)("host advertisement and requester gate reject %s", async (denial) => {
  const f = fixture();
  if (denial === "cleanup") Object.assign(f.session, { isCleanedUp: true });
  if (denial === "viewer") Object.assign(f.session, { viewerDesktop: true });
  if (denial === "automation")
    Object.assign(f.session, { authorization: new SessionAuthorization(["daemon.manage"]) });
  if (denial === "live-automation")
    Object.assign(f.session, {
      revalidatePrincipal: () => ({ permissions: ["daemon.manage"], developer: undefined }),
    });
  if (denial === "owner")
    Object.assign(f.session, { authorization: new SessionAuthorization(["automation.manage"]) });
  if (denial === "principal") Object.assign(f.session, { principalId: undefined });
  if (denial === "marker") f.manager.supportsExpectedRunCancellationAdmission = false;
  expect(f.session.allowsScheduleRunCancellation()).toBe(false);
  if (denial !== "marker") {
    await f.dispatch();
    expect(f.cancel).not.toHaveBeenCalled();
    expect(f.emitted).toMatchObject([
      { type: "rpc_error", payload: { error: "SCHEDULE_RUN_CANCEL_DENIED" } },
    ]);
  }
  expect(f.initialize).not.toHaveBeenCalled();
});

test.each(["revoke", "replace", "disconnect"] as const)(
  "a %s during metadata lookup cannot complete the old request",
  async (change) => {
    const f = fixture();
    const entered = gate();
    const release = gate();
    f.stored.mockImplementation(async () => {
      entered.resolve();
      await release.promise;
      return f.record;
    });
    const pending = f.dispatch();
    await entered.promise;
    if (change === "revoke") f.revoke();
    if (change === "replace") Object.assign(f.session, { principalId: "another-allowed-owner" });
    if (change === "disconnect") f.controller.abort();
    release.resolve();
    await pending;
    expect(f.emitted).toMatchObject([
      { type: "rpc_error", payload: { error: "SCHEDULE_RUN_CANCEL_DENIED" } },
    ]);
    expect(f.emitted.some((message) => message.type === "schedule/cancel-run/response")).toBe(
      false,
    );
    expect(f.initialize).not.toHaveBeenCalled();
  },
);

test.each(["owner", "workspace"] as const)(
  "a late %s replacement cannot receive the original result",
  async (change) => {
    const f = fixture();
    const entered = gate();
    const release = gate();
    f.cancel.mockImplementation(async (_input, authorize) => {
      (await authorize!(scope)).assertCurrent();
      entered.resolve();
      await release.promise;
      return { status: "settled" };
    });
    const pending = f.dispatch();
    await entered.promise;
    if (change === "owner") f.agent.owner = { kind: "device", principalId: "owner-B" };
    else f.agent.workspaceId = "workspace-B";
    release.resolve();
    await pending;
    expect(f.emitted).toMatchObject([
      { type: "rpc_error", payload: { error: "SCHEDULE_RUN_CANCEL_DENIED" } },
    ]);
    expect(f.initialize).not.toHaveBeenCalled();
  },
);

test.each(["agent", "workspace", "project", "stored-owner", "foreign-owner"] as const)(
  "inactive or changed %s metadata denies without initializing a provider",
  async (change) => {
    const f = fixture();
    if (change === "agent") f.record.archivedAt = "2026-10-18T00:00:00.000Z";
    if (change === "workspace")
      f.workspace.mockResolvedValue({
        workspaceId: "workspace",
        projectId: "project",
        archivedAt: "archived",
      });
    if (change === "project")
      f.project.mockResolvedValue({ projectId: "project", archivedAt: "archived" });
    if (change === "stored-owner") f.record.owner = { kind: "device", principalId: "owner-B" };
    if (change === "foreign-owner")
      f.agent.owner = { kind: "daemon", daemonId: "remote", executionId: "execution" };
    await f.dispatch();
    expect(f.emitted).toMatchObject([
      { type: "rpc_error", payload: { error: "SCHEDULE_RUN_CANCEL_DENIED" } },
    ]);
    expect(f.initialize).not.toHaveBeenCalled();
  },
);

test("new cancellation errors expose a fixed diagnostic rather than internal exception text", async () => {
  const f = fixture();
  f.cancel.mockRejectedValue(new Error("private provider/path/credential text"));
  await f.dispatch();
  expect(f.emitted).toEqual([
    {
      type: "rpc_error",
      payload: {
        requestId: "request",
        requestType: "schedule/cancel-run",
        error: "SCHEDULE_RUN_CANCEL_UNAVAILABLE",
        code: "schedule_request_failed",
      },
    },
  ]);
});

test.each(["stored-agent", "workspace", "project", "stored-owner"] as const)(
  "a late %s restriction denies final delivery after the original cancellation wait",
  async (change) => {
    const f = fixture();
    const entered = gate();
    const release = gate();
    f.cancel.mockImplementation(async (_input, authorize) => {
      (await authorize!(scope)).assertCurrent();
      entered.resolve();
      await release.promise;
      return { status: "settled" };
    });
    const pending = f.dispatch();
    await entered.promise;
    if (change === "stored-agent") f.record.archivedAt = "archived";
    if (change === "workspace")
      f.workspace.mockResolvedValue({
        workspaceId: "workspace",
        projectId: "project",
        archivedAt: "archived",
      });
    if (change === "project")
      f.project.mockResolvedValue({ projectId: "project", archivedAt: "archived" });
    if (change === "stored-owner") f.record.owner = { kind: "device", principalId: "owner-B" };
    release.resolve();
    await pending;
    expect(f.cancel).toHaveBeenCalledOnce();
    expect(f.emitted).toMatchObject([
      { type: "rpc_error", payload: { error: "SCHEDULE_RUN_CANCEL_DENIED" } },
    ]);
    expect(f.emitted.some((message) => message.type === "schedule/cancel-run/response")).toBe(
      false,
    );
    expect(f.initialize).not.toHaveBeenCalled();
  },
);

test("unchanged authority survives the final durable reread without dispatching again", async () => {
  const f = fixture();
  const entered = gate();
  const release = gate();
  f.cancel.mockImplementation(async (_input, authorize) => {
    (await authorize!(scope)).assertCurrent();
    entered.resolve();
    await release.promise;
    return { status: "settled" };
  });
  const pending = f.dispatch();
  await entered.promise;
  expect(f.emitted).toEqual([]);
  release.resolve();
  await pending;
  expect(f.cancel).toHaveBeenCalledOnce();
  expect(f.stored).toHaveBeenCalledTimes(2);
  expect(f.workspace).toHaveBeenCalledTimes(2);
  expect(f.project).toHaveBeenCalledTimes(2);
  expect(f.emitted).toMatchObject([
    { type: "schedule/cancel-run/response", payload: { status: "settled" } },
  ]);
  expect(f.initialize).not.toHaveBeenCalled();
});

test("an older Session composition without the trusted capture port remains unavailable", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const cancel = vi.fn();
  const handler = new ScheduleSession({
    host: { emit: (message) => emitted.push(message) },
    scheduleService: createStub<ScheduleService>({ cancelRun: cancel }),
    logger: pino({ level: "silent" }),
  });
  await handler.handleScheduleCancelRunRequest(request);
  expect(cancel).not.toHaveBeenCalled();
  expect(emitted).toMatchObject([
    { type: "rpc_error", payload: { error: "SCHEDULE_RUN_CANCEL_UNAVAILABLE" } },
  ]);
});
