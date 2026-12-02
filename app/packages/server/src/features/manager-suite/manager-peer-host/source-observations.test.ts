import { describe, expect, it, vi } from "vitest";
import type { ManagerProposal, ManagerTask } from "@getpaseo/protocol/manager";
import { ManagerPeerBindingSchema } from "@getpaseo/protocol/manager-peer";
import {
  managerDigest,
  ManagerError,
  type ManagerAuthority,
  type ManagerAdaptationAdmission,
  type ManagerExecutionPlan,
} from "../manager/index.js";
import {
  captureManagerSourceAdaptationObservation,
  captureManagerCurrentSourceExecution,
  refreshManagerCurrentExecutionContent,
} from "./source-observations.js";
import { deferManagerPeers } from "./deferred.js";
import { createManagerPeerSource } from "./source.js";
import { ManagerPeerError } from "../manager-peer/index.js";

/** Trusted metadata/native unit ports; actual admission WeakMap/CAS is checked by Core. */
function fixture() {
  const project = {
    hostId: "source",
    hostName: "Source",
    projectId: "p",
    workspaceId: "w",
    name: "P",
  };
  const resource = { provider: "claude", model: "configured" };
  const proposal: ManagerProposal = {
    revision: 1,
    digest: "a".repeat(64),
    title: "Report",
    outcome: "Checked report",
    projects: [project],
    teamId: "team",
    teamName: "Team",
    teamPurpose: "Report",
    manifestRevision: 0,
    sources: [],
    sourceEvidence: [],
    steps: [
      {
        ...project,
        id: "a1",
        specialistId: "producer",
        title: "Produce",
        objective: "Produce report",
        resource,
        dependencyIds: [],
        dependencyFailure: "block",
        expectedOutputs: ["report.txt"],
        completionCriteria: ["Complete"],
      },
    ],
    reviewer: {
      ...project,
      specialistId: "reviewer",
      role: "Reviewer",
      resource,
      criteria: ["Complete"],
    },
    output: { ...project, path: "report.txt" },
    limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
  };
  const task: ManagerTask = {
    id: "task",
    managerId: "manager",
    revision: 4,
    request: "Report",
    outcome: "Checked report",
    state: "needs_input",
    proposal,
    resultRevision: 1,
    deliverables: [],
    createdAt: "2026-10-13T00:00:00Z",
    updatedAt: "2026-10-13T00:00:00Z",
  };
  const plan: ManagerExecutionPlan = {
    version: 1,
    generation: 1,
    proposalRevision: 1,
    proposalDigest: proposal.digest,
    steps: proposal.steps,
    reason: "Fix content",
    previousOutputsDigest: managerDigest(task.deliverables),
    requestId: "repair",
    inputDigest: "b".repeat(64),
  };
  const principal = {
    principalKey: "owner",
    principalId: "owner-B",
    authorityKey: "owner-B",
    durable: true as const,
  };
  let revoked = false;
  const controller = new AbortController();
  const authority: ManagerAuthority = {
    principalKey: "owner",
    requestId: "repair",
    origin: "continuation",
    durablePrincipal: principal,
    signal: controller.signal,
    assertCurrent() {
      if (revoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
    },
    assertScope() {
      this.assertCurrent();
    },
    async recheck() {
      this.assertCurrent();
    },
  };
  const admission: ManagerAdaptationAdmission = {
    assertCurrent() {},
    assertCanAdapt() {},
    assertAppliedCurrent() {},
  };
  const claims = new WeakMap<object, "before" | "applied">([[admission, "before"]]);
  let record = {
    task: structuredClone(task),
    approvedEnvelope: proposal,
    durablePrincipal: principal,
    authorityKey: principal.authorityKey,
    executionPlan: undefined as ManagerExecutionPlan | undefined,
  };
  const manager = {
    id: "manager",
    hostId: "source",
    scope: { kind: "host" as const },
    agentId: "coordinator",
    workspaceId: "workspace",
  };
  const metadata = vi.fn((token: object, actual: ManagerTask) => {
    const phase = claims.get(token);
    if (!phase || managerDigest(actual) !== managerDigest(record.task))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return phase;
  });
  const host = {
    store: { getTask: () => record, requireManager: () => ({ identity: manager }) },
    service: {
      assertAdaptationMetadataCurrent: metadata,
      getEffectiveExecution() {
        const generation = record.executionPlan?.generation ?? 0;
        return {
          approvedEnvelope: proposal,
          execution: { generation },
          assertCurrent() {
            if ((record.executionPlan?.generation ?? 0) !== generation)
              throw new ManagerError("MANAGER_REVISION_CONFLICT");
          },
        };
      },
    },
  } as unknown as Parameters<typeof captureManagerSourceAdaptationObservation>[0];
  let nativeChanged = false;
  const native = vi.fn(() => {
    if (nativeChanged) throw new ManagerError("MANAGER_RESULT_STALE");
  });
  const full = vi.fn(() => {
    if (record.executionPlan) throw new ManagerError("MANAGER_REVISION_CONFLICT");
    native();
  });
  const capture = (token = admission) =>
    captureManagerSourceAdaptationObservation(host, { task, plan }, authority, token, {
      assertCurrent: full,
      assertObservationCurrent: native,
    });
  return {
    host,
    task,
    plan,
    authority,
    admission,
    capture,
    captureCurrent: (actual = record.task, expectedPlan = plan) =>
      captureManagerCurrentSourceExecution(host, { task: actual, plan: expectedPlan }, authority),
    metadata,
    native,
    full,
    controller,
    get successor() {
      return record.task;
    },
    apply() {
      record = {
        ...record,
        executionPlan: structuredClone(plan),
        task: {
          ...structuredClone(task),
          revision: 5,
          resultRevision: 2,
          executionGeneration: 1,
          state: "queued",
          queue: undefined,
          review: undefined,
          failure: undefined,
          updatedAt: "2026-10-13T01:00:00Z",
        },
      };
      claims.set(admission, "applied");
    },
    release() {
      claims.delete(admission);
    },
    revoke() {
      revoked = true;
    },
    changeNative() {
      nativeChanged = true;
    },
    changePlan() {
      record.executionPlan!.reason = "Different plan";
    },
    changeIssuer() {
      record = { ...record, durablePrincipal: { ...principal, principalId: "other" } };
    },
    changeManager() {
      manager.agentId = "other";
    },
  };
}

describe("owner-bound Source adaptation observation", () => {
  it("rereads foreign output before capturing adaptation and preserves the actual native read rejection", async () => {
    const f = fixture();
    const project = { ...f.task.proposal.projects[0]!, hostId: "target" };
    f.task.proposal.projects.push(project);
    f.task.proposal.steps[0]!.hostId = project.hostId;
    f.task.proposal.output = { ...f.task.proposal.output, hostId: project.hostId };
    f.task.deliverables = [
      {
        ...project,
        id: "output",
        agentId: "producer",
        path: "report.txt",
        name: "report.txt",
        mimeType: "text/plain",
        fileReference: "file",
        revision: "revision",
        sizeBytes: 1,
        digest: "c".repeat(64),
        availability: "available",
      },
    ];
    f.successor.proposal = structuredClone(f.task.proposal);
    f.successor.deliverables = structuredClone(f.task.deliverables);
    f.plan.previousOutputsDigest = managerDigest(f.task.deliverables);
    const original = structuredClone(f.successor);
    const binding = ManagerPeerBindingSchema.parse({
      version: 1,
      grantId: "grant",
      generation: 1,
      sourceHostId: "source",
      sourcePin: Buffer.alloc(32, 1).toString("base64"),
      targetHostId: "target",
      targetPin: Buffer.alloc(32, 2).toString("base64"),
      sourceTaskId: f.task.id,
      sourceManagerId: f.task.managerId,
      proposalRevision: f.task.proposal.revision,
      proposalDigest: f.task.proposal.digest,
      envelopeDigest: managerDigest(f.task.proposal),
      resourcesDigest: managerDigest("resources"),
      targetProjectId: project.projectId,
      targetWorkspaceId: project.workspaceId,
      targetTaskId: "target-task",
    });
    const link = { state: "active", binding };
    const peer = {
      links: {
        find: () => link,
        get: () => link,
        list: () => [],
        subscribe: () => () => {},
      },
      sourceTask: () => ({ task: f.successor }),
    } as unknown as ReturnType<Parameters<typeof createManagerPeerSource>[0]["peer"]>;
    const source = createManagerPeerSource({
      hostId: "source",
      host: () => f.host,
      peer: () => peer,
      sourceAuthority: async () => f.authority,
    });
    const failure = new ManagerPeerError("MANAGER_PEER_EXPIRED");
    const request = vi.spyOn(source.connections, "request").mockRejectedValue(failure);
    try {
      await expect(
        source.captureAdaptation(f.successor, f.authority, f.plan, f.admission),
      ).rejects.toBe(failure);
      expect(request).toHaveBeenCalledOnce();
      expect(request.mock.calls[0]![1]).toMatch(/^outputs:/);
      expect(request.mock.calls[0]![2]).toEqual({ operation: "status" });
      expect(f.successor).toEqual(original);
      expect(f.metadata).toHaveBeenCalledWith(f.admission, f.successor);
    } finally {
      request.mockRestore();
      await source.close();
    }
  });
  it("accepts the applied owner phase while the ordinary original Source guard stays denied", () => {
    const f = fixture();
    const paired = f.capture();
    f.apply();
    expect(() => f.full()).toThrow("MANAGER_REVISION_CONFLICT");
    expect(() => paired.assertCurrent()).toThrow();
    const count = f.native.mock.calls.length;
    paired.assertAppliedCurrent(f.successor);
    expect(f.native).toHaveBeenCalledTimes(count + 1);
    expect(f.metadata).toHaveBeenLastCalledWith(f.admission, f.successor);
  });
  it("denies a forged token without invoking its methods or the native fence", () => {
    const f = fixture();
    const forged = {
      assertCurrent: vi.fn(),
      assertCanAdapt: vi.fn(),
      assertAppliedCurrent: vi.fn(),
    };
    expect(() => f.capture(forged)).toThrow("MANAGER_ACCESS_DENIED");
    expect(forged.assertCurrent).not.toHaveBeenCalled();
    expect(f.native).not.toHaveBeenCalled();
  });
  it("denies applied use before the owner's provisional phase", () => {
    const f = fixture();
    const paired = f.capture();
    expect(() => paired.assertAppliedCurrent(f.task)).toThrow();
  });
  it.each([
    "release",
    "revoke",
    "changeNative",
    "changePlan",
    "changeIssuer",
    "changeManager",
  ] as const)("keeps the final %s fence", (change) => {
    const f = fixture();
    const paired = f.capture();
    f.apply();
    f[change]();
    expect(() => paired.assertAppliedCurrent(f.successor)).toThrow();
  });
  it("denies cross-task or altered supplied successor metadata", () => {
    const f = fixture();
    const paired = f.capture();
    f.apply();
    expect(() => paired.assertAppliedCurrent({ ...f.successor, id: "other" })).toThrow();
    expect(() => paired.assertAppliedCurrent({ ...f.successor, resultRevision: 3 })).toThrow();
  });
  it("denies abort after metadata application", () => {
    const f = fixture();
    const paired = f.capture();
    f.apply();
    f.controller.abort();
    expect(() => paired.assertAppliedCurrent(f.successor)).toThrow();
  });
});

describe("ordinary committed Source execution", () => {
  function contentFixture() {
    const f = fixture();
    f.task.deliverables = [
      {
        ...f.task.proposal.projects[0]!,
        hostId: "target",
        id: "output",
        agentId: "producer",
        path: "report.txt",
        name: "report.txt",
        mimeType: "text/plain",
        fileReference: "file",
        revision: "revision",
        sizeBytes: 1,
        digest: "c".repeat(64),
        availability: "available",
      },
    ];
    f.plan.previousOutputsDigest = managerDigest(f.task.deliverables);
    f.apply();
    return f;
  }
  it("rereads foreign output through the current owner before relying on its fresh fence", async () => {
    const f = contentFixture();
    const current = f.captureCurrent();
    const fresh = vi.fn();
    const readOutput = vi.fn(async () => ({ assertCurrent: fresh }));
    await refreshManagerCurrentExecutionContent(f.successor, f.authority, current, {
      hostId: "source",
      readOutput,
      readSources: vi.fn(async () => []),
    });
    expect(readOutput).toHaveBeenCalledWith(
      f.successor.deliverables[0],
      f.authority,
      1,
      f.successor,
    );
    expect(fresh).toHaveBeenCalledTimes(1);
    expect(f.metadata).not.toHaveBeenCalled();
  });
  it("denies actor revocation after a held fresh read before accepting the returned fence", async () => {
    const f = contentFixture();
    const current = f.captureCurrent();
    const fresh = vi.fn();
    let release!: (value: { assertCurrent(): void }) => void;
    const held = new Promise<{ assertCurrent(): void }>((resolve) => {
      release = resolve;
    });
    const operation = refreshManagerCurrentExecutionContent(f.successor, f.authority, current, {
      hostId: "source",
      readOutput: () => held,
      readSources: vi.fn(async () => []),
    });
    const denied = expect(operation).rejects.toThrow("MANAGER_ACCESS_DENIED");
    f.revoke();
    release({ assertCurrent: fresh });
    await denied;
    expect(fresh).not.toHaveBeenCalled();
  });
  it("preserves failure of a newly returned native content fence", async () => {
    const f = contentFixture();
    const current = f.captureCurrent();
    const failure = new ManagerError("MANAGER_RESULT_STALE");
    await expect(
      refreshManagerCurrentExecutionContent(f.successor, f.authority, current, {
        hostId: "source",
        readOutput: async () => ({
          assertCurrent() {
            throw failure;
          },
        }),
        readSources: vi.fn(async () => []),
      }),
    ).rejects.toBe(failure);
  });
  it("forwards current execution to the live native owner with the same arguments and Promise", async () => {
    const guard = { assertCurrent: vi.fn() };
    const result = Promise.resolve(guard);
    const owner = {
      captureExecutionCurrent: vi.fn(function (this: unknown, ..._args: unknown[]) {
        expect(this).toBe(owner);
        return result;
      }),
    };
    const peers = deferManagerPeers(
      () => owner as unknown as NonNullable<ReturnType<Parameters<typeof deferManagerPeers>[0]>>,
    );
    const f = fixture();
    const forwarded = peers.captureExecutionCurrent!(f.task, f.authority, f.plan);
    expect(forwarded).toBe(result);
    expect(await forwarded).toBe(guard);
    expect(owner.captureExecutionCurrent).toHaveBeenCalledWith(f.task, f.authority, f.plan);
  });
  it("uses the installed current generation without an adaptation token or applied proof", () => {
    const f = fixture();
    expect(() => f.captureCurrent()).toThrow();
    f.apply();
    const current = f.captureCurrent();
    current();
    expect(f.metadata).not.toHaveBeenCalled();
    expect(() => f.full()).toThrow("MANAGER_REVISION_CONFLICT");
  });
  it.each(["revoke", "changePlan", "changeIssuer", "changeManager"] as const)(
    "denies %s after the current-generation capture",
    (change) => {
      const f = fixture();
      f.apply();
      const current = f.captureCurrent();
      f[change]();
      expect(current).toThrow();
    },
  );
  it("denies a different task or plan before issuing current proof", () => {
    const f = fixture();
    f.apply();
    expect(() => f.captureCurrent({ ...f.successor, resultRevision: 99 })).toThrow();
    expect(() => f.captureCurrent(f.successor, { ...f.plan, generation: 2 })).toThrow();
    expect(f.metadata).not.toHaveBeenCalled();
  });
});
