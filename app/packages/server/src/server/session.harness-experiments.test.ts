import { expect, test, vi } from "vitest";
import { dirname } from "node:path";
import { Session } from "./session.js";
import { withInertSubsessions } from "../test-utils/session-subsessions.js";
import {
  SessionAuthorization,
  OWNER_PERMISSIONS,
  type DaemonPermission,
} from "./authorization/index.js";
import { HarnessExperimentService } from "../features/providers/harness-experiments/index.js";
import { HarnessExperimentSession } from "./session/harness-experiment-session.js";

// Structural base: the request dispatch lives in HarnessExperimentSession, not in Session.
// The fixture wires the real class over the same live-authority callbacks Session passes it.
function wireHarnessSession(session: Session): void {
  const target = session as unknown as {
    harnessExperiments?: HarnessExperimentService;
    isRemote: boolean;
    principalId?: string;
  };
  Object.assign(session, {
    harnessExperimentSession: new HarnessExperimentSession({
      service: target.harnessExperiments,
      ownerAllowed: () => session["harnessExperimentOwnerAllowed"](),
      principalId: () => (target.isRemote ? target.principalId! : "owner"),
      emit: (message) => session["emit"](message),
    }),
  });
  withInertSubsessions(session);
}

const request = {
  type: "harness_experiment_set_request",
  requestId: "r",
  projectId: "p",
  enabled: true,
} as const;
// The Developer access level is not part of Amble; only Owner and viewer remain.
function fixture(role: "owner" | "viewer" = "owner", remote = false) {
  let current = true;
  const write = vi.fn(async () => {});
  const service = new HarnessExperimentService({
    read: async () => null,
    write,
    getProject: async (id) => (id === "p" ? {} : null),
  });
  const agent = {
    id: "a",
    workspaceId: "w",
    provider: "amble-ai",
    cwd: process.cwd(),
    session: {},
    config: { model: "m" },
  };
  let permissions: readonly DaemonPermission[] = [];
  if (role === "owner") permissions = OWNER_PERMISSIONS;
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    isCleanedUp: false,
    isRemote: remote,
    principalId: remote ? "device-owner" : undefined,
    viewerDesktop: role === "viewer",
    harnessExperiments: service,
    harnessLifetime: new AbortController(),
    authorization: new SessionAuthorization(permissions, role === "viewer"),
    revalidatePrincipal: () => (current ? { permissions: OWNER_PERMISSIONS } : null),
    sessionLogger: { trace: () => {}, error: () => {} },
    inflightRequests: 0,
    peakInflightRequests: 0,
    delivery: {
      currentSource: undefined,
      request: (_source: unknown, _message: unknown, work: () => Promise<void>) => work(),
    },
    emit: vi.fn(),
    agentManager: {
      getAgent: () => ({ ...agent }),
      isRemoteModelProvider: () => false,
      supportsHarnessExperiments: (provider: string) => provider === "amble-ai",
    },
    workspaceRegistry: { get: async () => ({ id: "w", projectId: "p", cwd: process.cwd() }) },
  });
  Object.assign(session, {
    assertHarnessExperimentOwner: () => {
      if (!session["harnessExperimentOwnerAllowed"]()) throw new Error("HARNESS_EXPERIMENT_DENIED");
    },
  });
  wireHarnessSession(session);
  return {
    session,
    service,
    write,
    agent,
    revoke: () => {
      current = false;
    },
  };
}
test.each(["viewer"] as const)(
  "%s denial precedes parsing and storage, including malformed/forged values",
  async (role) => {
    const f = fixture(role);
    await f.session.handleMessage({
      ...request,
      enabled: "forged",
      projectPath: "private",
    } as never);
    expect(f.write).not.toHaveBeenCalled();
    expect(f.session["emit"]).toHaveBeenCalledWith(expect.objectContaining({ type: "rpc_error" }));
    expect(JSON.stringify(vi.mocked(f.session["emit"]).mock.calls)).not.toContain("private");
  },
);
test("Owner can persist an opt-in, read it, and never select an arbitrary path/project", async () => {
  const f = fixture();
  await f.session.handleMessage(request);
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({
      type: "harness_experiment_set_response",
      payload: expect.objectContaining({
        snapshot: expect.objectContaining({ enabled: true, projectId: "p" }),
      }),
    }),
  );
  await f.session.handleMessage({
    type: "harness_experiment_get_request",
    requestId: "g",
    projectId: "p",
  });
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: "harness_experiment_get_response" }),
  );
  const writes = f.write.mock.calls.length;
  await f.session.handleMessage({ ...request, projectId: "C:/secret" });
  await f.session.handleMessage({ ...request, profile: "forged" } as never);
  expect(f.write.mock.calls.length).toBe(writes);
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: "rpc_error" }),
  );
});

test("explicit Harness² selection uses v2 while strict old reads and mutations stay compatible", async () => {
  const f = fixture();
  await f.session.handleMessage({ ...request, selectionVersion: 2, harness: "harness2" });
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({
      type: "harness_experiment_set_response",
      payload: expect.objectContaining({
        snapshot: expect.objectContaining({ version: 2, enabled: true, harness: "harness2" }),
      }),
    }),
  );
  await f.session.handleMessage({
    type: "harness_experiment_get_request",
    requestId: "old",
    projectId: "p",
  });
  const legacy = vi.mocked(f.session["emit"]).mock.calls.at(-1)![0];
  expect(legacy).toEqual({
    type: "harness_experiment_get_response",
    payload: {
      requestId: "old",
      snapshot: {
        projectId: "p",
        enabled: false,
        version: 1,
        supportedRuntimes: ["remote-model"],
        lastReport: null,
      },
    },
  });
  const binding = (await f.session["resolveHarnessExperiment"]("a"))!;
  expect(binding.harness).toBe("harness2");
  await f.session.handleMessage(request);
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "HARNESS_EXPERIMENT_CONFLICT" }),
    }),
  );
  expect(binding.signal.aborted).toBe(false);
  await f.session.handleMessage({ ...request, selectionVersion: 2, harness: "adaptive" });
  expect(binding.signal.aborted).toBe(true);
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({
      payload: expect.objectContaining({
        snapshot: expect.objectContaining({ harness: "adaptive", enabled: true }),
      }),
    }),
  );
});
test("revoked remote Owner cannot enable or receive a snapshot after async storage", async () => {
  const f = fixture("owner", true);
  f.write.mockImplementationOnce(async () => {
    f.revoke();
  });
  await f.session.handleMessage(request);
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({
      type: "rpc_error",
      payload: expect.objectContaining({ code: "HARNESS_EXPERIMENT_DENIED" }),
    }),
  );
  expect(
    vi.mocked(f.session["emit"]).mock.calls.every(([message]) => message.type === "rpc_error"),
  ).toBe(true);
});
test("settings unavailable is truthful; native providers remain baseline", async () => {
  const f = fixture();
  Object.assign(f.session, { harnessExperiments: undefined });
  wireHarnessSession(f.session);
  await f.session.handleMessage(request);
  expect(f.session["emit"]).toHaveBeenLastCalledWith(
    expect.objectContaining({
      payload: expect.objectContaining({ code: "HARNESS_EXPERIMENT_UNAVAILABLE" }),
    }),
  );
  const native = fixture();
  native.agent.provider = "codex";
  await native.session.handleMessage(request);
  expect(await native.session["resolveHarnessExperiment"]("a")).toBeUndefined();
});
test("runtime bindings require current Owner/project/runtime/model", async () => {
  const f = fixture("owner", true);
  await f.session.handleMessage(request);
  const binding = (await f.session["resolveHarnessExperiment"]("a"))!;
  await binding.assertCurrent();
  f.agent.config.model = "changed-destination";
  await expect(binding.assertCurrent()).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
  f.agent.config.model = "m";
  f.revoke();
  await expect(binding.assertCurrent()).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
});
test("legacy report output is filtered against current remote Owner authority", async () => {
  const f = fixture("owner", true);
  const reply = vi.fn(() => true);
  Object.assign(f.session.delivery, { reply });
  const message = {
    type: "harness_experiment_get_response",
    payload: {
      requestId: "r",
      snapshot: {
        projectId: "p",
        enabled: true,
        version: 1,
        supportedRuntimes: [],
        lastReport: null,
      },
    },
  } as const;
  f.revoke();
  // The fixture replaces emit with a spy; the real outbound filter is the prototype method.
  (Session.prototype as unknown as { emit(message: unknown): void }).emit.call(f.session, message);
  expect(reply).not.toHaveBeenCalled();
});

test("canonical workspace escape and a model changed during async refresh are denied", async () => {
  const f = fixture();
  await f.session.handleMessage(request);
  f.agent.cwd = dirname(process.cwd());
  await expect(f.session["resolveHarnessExperiment"]("a")).rejects.toThrow(
    "HARNESS_EXPERIMENT_DENIED",
  );
  f.agent.cwd = process.cwd();
  const binding = (await f.session["resolveHarnessExperiment"]("a"))!;
  Object.assign(f.session, {
    workspaceRegistry: {
      get: async () => {
        f.agent.config.model = "changed-during-read";
        return { projectId: "p", cwd: process.cwd() };
      },
    },
  });
  await expect(binding.assertCurrent()).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
});

test("native remote wrappers cannot borrow managed remote experiment support", async () => {
  const f = fixture();
  await f.session.handleMessage(request);
  f.agent.provider = "remote-native-opencode";
  Object.assign(f.session, {
    agentManager: {
      getAgent: () => ({ ...f.agent }),
      isRemoteModelProvider: () => true,
      supportsHarnessExperiments: (provider: string) => provider === "remote-managed",
    },
  });
  expect(await f.session["resolveHarnessExperiment"]("a")).toBeUndefined();
  expect(f.write).toHaveBeenCalledTimes(1);
  f.agent.provider = "remote-managed";
  const binding = (await f.session["resolveHarnessExperiment"]("a"))!;
  await binding.assertCurrent();
  await binding.finalize?.();
});
