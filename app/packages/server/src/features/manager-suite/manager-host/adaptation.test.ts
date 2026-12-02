import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { ManagerProposal, ManagerTask } from "@getpaseo/protocol/manager";
import {
  managerDigest,
  ManagerError,
  type ManagerAuthority,
  type ManagerAdaptationAdmission,
} from "../manager/index.js";
import type { ManagerExecutionPlan } from "../manager/execution-plan/index.js";
import { createManagerAdaptation } from "./adaptation.js";

function fixture() {
  const project = {
    hostId: "source",
    hostName: "Source",
    projectId: "a",
    workspaceId: "aw",
    name: "A",
  };
  const remoteProject = { ...project, hostId: "target", projectId: "b", workspaceId: "bw" };
  const resource = { provider: "claude", model: "configured" };
  const proposal: ManagerProposal = {
    revision: 1,
    digest: "a".repeat(64),
    title: "Report",
    outcome: "Checked report",
    projects: [project, remoteProject],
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
      ...remoteProject,
      specialistId: "reviewer",
      role: "Reviewer",
      resource,
      criteria: ["Complete"],
    },
    output: { ...project, path: "report.txt" },
    limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
  };
  const bytes = Buffer.from("actual report");
  const output = {
    ...project,
    id: "output",
    name: "report.txt",
    mimeType: "text/plain",
    agentId: "producer",
    path: "report.txt",
    fileReference: "file",
    revision: "revision",
    sizeBytes: bytes.length,
    digest: createHash("sha256").update(bytes).digest("hex"),
    availability: "available" as const,
  };
  const task: ManagerTask = {
    id: "task",
    managerId: "manager",
    revision: 5,
    request: "Report",
    outcome: "Checked report",
    state: "needs_input",
    proposal,
    resultRevision: 1,
    deliverables: [output],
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
  let revoked = false;
  let remoteChanged = false;
  let configured = true;
  let currentBytes = bytes;
  const authority: ManagerAuthority = {
    principalKey: "owner",
    requestId: "repair",
    origin: "continuation",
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
  let currentTask = task;
  let currentPlan: ManagerExecutionPlan | undefined;
  const files = {
    assertPlacement: vi.fn((value: { hostId: string }) => {
      if (value.hostId !== "source") throw new Error("Foreign local FS check");
    }),
    readFile: vi.fn(async () => ({ revision: "revision", bytes: currentBytes })),
    snapshotFile: vi.fn(() => ({ revision: "revision", bytes: currentBytes })),
  };
  const authorizeData = vi.fn(async () => authority.assertCurrent());
  const host = {
    service: {
      getEffectiveExecution: () => {
        const generation = currentPlan?.generation ?? 0;
        return {
          approvedEnvelope: proposal,
          task: currentTask,
          plan: currentPlan,
          assertCurrent() {
            authority.assertCurrent();
            if ((currentPlan?.generation ?? 0) !== generation)
              throw new ManagerError("MANAGER_REVISION_CONFLICT");
          },
        };
      },
    },
    store: {
      requireManager: () => ({ identity: { id: "manager", agentId: "coordinator" } }),
      getTask: () => ({ task: currentTask, executionPlan: currentPlan }),
    },
    files,
    authorizeData,
    assertSourceCurrent: vi.fn(),
  } as unknown as ReturnType<Parameters<typeof createManagerAdaptation>[0]["host"]>;
  const captureAdaptation = vi.fn(async () => ({
    assertCurrent() {
      if (remoteChanged) throw new ManagerError("MANAGER_RESULT_STALE");
    },
    assertAppliedCurrent() {
      if (remoteChanged) throw new ManagerError("MANAGER_RESULT_STALE");
    },
  }));
  const captureExecutionCurrent = vi.fn(async () => ({
    assertCurrent() {
      if (remoteChanged) throw new ManagerError("MANAGER_RESULT_STALE");
    },
  }));
  const peers = { captureAdaptation, captureExecutionCurrent } as ReturnType<
    NonNullable<Parameters<typeof createManagerAdaptation>[0]["peers"]>
  >;
  // Adapter unit ports; the real token owner is covered by the Core controls.
  const admission: ManagerAdaptationAdmission = {
    assertCurrent() {},
    assertCanAdapt() {},
    assertAppliedCurrent() {},
  };
  const ports = {
    hostId: "source",
    host: () => host,
    peers: () => peers,
    assertResource() {
      if (!configured) throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
    },
  };
  return {
    task,
    plan,
    admission,
    authority,
    ports,
    files,
    authorizeData,
    captureAdaptation,
    captureExecutionCurrent,
    get currentTask() {
      return currentTask;
    },
    apply() {
      currentPlan = structuredClone(plan);
      currentTask = {
        ...structuredClone(task),
        revision: task.revision + 1,
        resultRevision: task.resultRevision + 1,
        executionGeneration: plan.generation,
        state: "queued",
        queue: undefined,
        review: undefined,
        failure: undefined,
        updatedAt: "2026-10-13T01:00:00Z",
      };
    },
    changeAppliedPlan() {
      currentPlan!.reason = "Different plan";
    },
    changeAppliedTask() {
      currentTask.resultRevision++;
    },
    revoke() {
      revoked = true;
    },
    changeRemote() {
      remoteChanged = true;
    },
    disableResource() {
      configured = false;
    },
    changeBytes() {
      currentBytes = Buffer.from("other report");
    },
  };
}

describe("native Manager repair composition", () => {
  it("revalidates the installed foreign plan with full current proof and no applied authority", async () => {
    const f = fixture();
    f.apply();
    const guard = await createManagerAdaptation(f.ports).validate(
      { task: f.currentTask, plan: f.plan },
      f.authority,
    );
    guard.assertCurrent();
    expect(f.captureExecutionCurrent).toHaveBeenCalledWith(f.currentTask, f.authority, f.plan);
    expect(f.captureAdaptation).not.toHaveBeenCalled();
    expect(() => guard.assertAppliedCurrent()).toThrow("MANAGER_UNAVAILABLE");
  });
  it.each([
    "revoke",
    "changeRemote",
    "disableResource",
    "changeBytes",
    "changeAppliedPlan",
    "changeAppliedTask",
  ] as const)("retains %s in ordinary committed-plan revalidation", async (change) => {
    const f = fixture();
    f.apply();
    const guard = await createManagerAdaptation(f.ports).validate(
      { task: f.currentTask, plan: f.plan },
      f.authority,
    );
    f[change]();
    expect(() => guard.assertCurrent()).toThrow();
  });
  it("does not treat a different prospective plan as the installed current plan", async () => {
    const f = fixture();
    f.apply();
    await expect(
      createManagerAdaptation(f.ports).validate(
        { task: f.currentTask, plan: { ...f.plan, reason: "Different" } },
        f.authority,
      ),
    ).rejects.toThrow("MANAGER_UNAVAILABLE");
    expect(f.captureExecutionCurrent).not.toHaveBeenCalled();
  });
  it("requires the native admission for foreign observation phases", async () => {
    const f = fixture();
    await expect(
      createManagerAdaptation(f.ports).validate({ task: f.task, plan: f.plan }, f.authority),
    ).rejects.toThrow("MANAGER_UNAVAILABLE");
    expect(f.captureAdaptation).not.toHaveBeenCalled();
  });
  it("captures foreign ownership without applying a local filesystem fence to it", async () => {
    const f = fixture();
    const guard = await createManagerAdaptation(f.ports).validate(f, f.authority);
    guard.assertCurrent();
    expect(
      f.files.assertPlacement.mock.calls.every(([placement]) => placement.hostId === "source"),
    ).toBe(true);
    expect(f.captureAdaptation).toHaveBeenCalledWith(f.task, f.authority, f.plan, f.admission);
  });

  it.each(["revoke", "changeRemote", "disableResource", "changeBytes"] as const)(
    "keeps the final %s fence after admission",
    async (change) => {
      const f = fixture();
      const guard = await createManagerAdaptation(f.ports).validate(f, f.authority);
      f[change]();
      expect(() => guard.assertCurrent()).toThrow();
    },
  );

  it("denies actor revocation during an awaited native read", async () => {
    const f = fixture();
    f.authorizeData.mockImplementation(async () => f.revoke());
    await expect(createManagerAdaptation(f.ports).validate(f, f.authority)).rejects.toThrow(
      "MANAGER_ACCESS_DENIED",
    );
    expect(f.captureAdaptation).not.toHaveBeenCalled();
  });

  it("requires a real foreign capture port", async () => {
    const f = fixture();
    await expect(
      createManagerAdaptation({ ...f.ports, peers: undefined }).validate(f, f.authority),
    ).rejects.toThrow("MANAGER_UNAVAILABLE");
  });

  it("denies task progress before the final repair CAS", async () => {
    const f = fixture();
    const guard = await createManagerAdaptation(f.ports).validate(f, f.authority);
    f.task.revision++;
    expect(() => guard.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");
  });

  it("admits exactly the intended successor while the ordinary captured guard stays strict", async () => {
    const f = fixture();
    const guard = await createManagerAdaptation(f.ports).validate(f, f.authority);
    expect(() => guard.assertAppliedCurrent()).toThrow();
    f.apply();
    expect(() => guard.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");
    expect(() => guard.assertAppliedCurrent()).not.toThrow();
  });

  it.each([
    "revoke",
    "changeRemote",
    "disableResource",
    "changeBytes",
    "changeAppliedPlan",
    "changeAppliedTask",
  ] as const)("retains the %s fence after the intended CAS", async (change) => {
    const f = fixture();
    const guard = await createManagerAdaptation(f.ports).validate(f, f.authority);
    f.apply();
    f[change]();
    expect(() => guard.assertAppliedCurrent()).toThrow();
  });
});
