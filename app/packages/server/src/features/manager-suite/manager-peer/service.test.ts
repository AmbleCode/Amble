import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deriveSharedKey,
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
} from "@getpaseo/relay/e2ee";
import {
  ManagerPeerEnrollmentSchema,
  type ManagerPeerBinding,
  type ManagerPeerEvidence,
  type ManagerPeerPayload,
  type ManagerPeerResult,
} from "@getpaseo/protocol/manager-peer";
import {
  createManagerPeerProofPort,
  createManagerPeerService,
  managerPeerChallengeRequest as nativeChallengeRequest,
  managerPeerDigest,
  ManagerPeerStore,
  ManagerPeerError,
  type ManagerPeerPorts,
} from "./index.js";
import { managerPeerExecutionRef } from "../manager-peer-execution/index.js";
import type { ManagerPeerExecutionRef } from "@getpaseo/protocol/manager-peer-execution-ref";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

// Injected native task boundary for these crypto/store units; receiving tests own actual core execution.
const sourceExecutions = new Map<string, ManagerPeerExecutionRef>();
const sourceKey = (binding: ManagerPeerBinding) =>
  JSON.stringify([binding.sourcePin, binding.sourceTaskId]);
function managerPeerChallengeRequest(
  binding: ManagerPeerBinding,
  requestId: string,
  payload: ManagerPeerPayload,
) {
  return nativeChallengeRequest(
    binding,
    requestId,
    payload,
    sourceExecutions.get(sourceKey(binding)),
  );
}

const disposals: Array<() => void> = [];
afterEach(() => {
  for (const dispose of disposals.splice(0).toReversed()) dispose();
  vi.useRealTimers();
  sourceExecutions.clear();
});
const denied = () => {
  throw new ManagerPeerError("MANAGER_PEER_ACCESS_DENIED");
};

function selectedEvidence(project: string) {
  return {
    hostId: "target",
    projectId: project,
    workspaceId: `workspace-${project}`,
    sourceId: "selected",
    selectionRevision: 1,
    manifestRevision: 1,
    availability: "available" as const,
    revision: "actual-test-port-revision",
    revisionKind: "file" as const,
    digest: managerPeerDigest("saved text"),
    limited: false,
    passages: [{ locator: "line 1", text: "saved text" }],
  };
}

function envelope(sourcePin: string, targetPin: string, project = "project") {
  const placement = { hostId: "target", projectId: project, workspaceId: `workspace-${project}` };
  const now = "2026-10-13T12:00:00.000Z";
  return ManagerPeerEnrollmentSchema.parse({
    version: 1,
    sourceHostId: "source",
    sourcePin,
    targetHostId: "target",
    targetPin,
    targetProjectId: project,
    targetWorkspaceId: placement.workspaceId,
    task: {
      id: `task-${project}`,
      managerId: "manager",
      request: "Create an annual spreadsheet",
      outcome: "Saved annual spreadsheet",
      approved: {
        proposalRevision: 1,
        proposalDigest: "a".repeat(64),
        approvedAt: now,
        requestId: "human-approval",
      },
      proposal: {
        revision: 1,
        digest: "a".repeat(64),
        title: "Annual report",
        outcome: "Saved annual spreadsheet",
        projects: [{ ...placement, name: project, hostName: "Target computer" }],
        teamId: "team",
        teamName: "Annual report specialists",
        teamPurpose: "Report",
        manifestRevision: 1,
        sources: [
          {
            ...placement,
            id: "selected",
            title: "Source",
            selectionRevision: 1,
            kind: "local",
            path: "report.md",
            format: "md",
          },
        ],
        sourceEvidence: [selectedEvidence(project)],
        steps: [
          {
            ...placement,
            id: "step",
            specialistId: "writer",
            title: "Write report",
            objective: "Save annual report",
            resource: { provider: "codex", model: "gpt-6.1-sol" },
            dependencyIds: [],
            dependencyFailure: "block",
            expectedOutputs: ["report.xlsx"],
            completionCriteria: ["All actual years"],
          },
        ],
        reviewer: {
          ...placement,
          specialistId: "reviewer",
          role: "Reviewer",
          resource: { provider: "codex", model: "gpt-6.1-sol" },
          criteria: ["Review actual saved output"],
        },
        limits: { maxConcurrentWorkers: 2, runningSeconds: 300, reportedCostUsd: null },
        output: { ...placement, path: "report.xlsx" },
      },
    },
  });
}

function sourceOnlyEnvelope(sourcePin: string, targetPin: string) {
  const result = envelope(sourcePin, targetPin);
  const other = {
    hostId: "source",
    projectId: "producer-project",
    workspaceId: "producer-workspace",
  };
  result.task.proposal.projects.push({ ...other, name: "Producer B", hostName: "Source computer" });
  result.task.proposal.steps = result.task.proposal.steps.map((step) => ({ ...step, ...other }));
  result.task.proposal.reviewer = { ...result.task.proposal.reviewer, ...other };
  result.task.proposal.output = { ...result.task.proposal.output, ...other };
  return result;
}

function fixture(
  options: { missingExecute?: boolean; missingRead?: boolean; allowReviewProof?: boolean } = {},
) {
  const directory = createTempDirSync("amble-manager-peer-", { cleanup: "manual" });
  const file = path.join(directory, "peer.sqlite");
  const sourceKeys = generateKeyPair();
  const targetKeys = generateKeyPair();
  const sourcePin = exportPublicKey(sourceKeys.publicKey);
  const targetPin = exportPublicKey(targetKeys.publicKey);
  const targets = new Map([
    ["project", "target-generation"],
    ["other", "other-generation"],
  ]);
  const issuers = new Map([
    ["task-project", "issuer-generation"],
    ["task-other", "issuer-generation"],
  ]);
  let now = 100000;
  let offline = false;
  let executeCount = 0;
  let readCount = 0;
  let fault = false;
  let readHook: (() => void | Promise<void>) | undefined;
  let customEvidence: ManagerPeerEvidence | undefined;
  const suspended = vi.fn();
  const sourceProof = createManagerPeerProofPort({
    hostId: "source",
    publicPin: sourcePin,
    derivePeerSharedKey: (pin) => deriveSharedKey(sourceKeys.secretKey, importPublicKey(pin)),
    assertSourceTaskCurrent(binding) {
      const captured = issuers.get(binding.sourceTaskId);
      if (!captured) denied();
      return {
        assertCurrent: () => {
          if (issuers.get(binding.sourceTaskId) !== captured) denied();
        },
      };
    },
    assertSourceOperationCurrent(challenge) {
      if (
        (challenge.operation === "acceptReview" || challenge.operation === "resumeReview") &&
        !options.allowReviewProof
      )
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const execution = sourceExecutions.get(sourceKey(challenge.binding));
      const assertCurrent = () => {
        if (
          !execution ||
          managerPeerDigest(sourceExecutions.get(sourceKey(challenge.binding))) !==
            managerPeerDigest(execution) ||
          managerPeerDigest(challenge.execution) !== managerPeerDigest(execution)
        )
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      };
      assertCurrent();
      return { assertCurrent };
    },
  });
  const targetProof = createManagerPeerProofPort({
    hostId: "target",
    publicPin: targetPin,
    derivePeerSharedKey: (pin) => deriveSharedKey(targetKeys.secretKey, importPublicKey(pin)),
  });
  const ports: ManagerPeerPorts<{ nativeHumanApproval: string }> = {
    async verifyEnrollment(value, context) {
      if (context.nativeHumanApproval !== "verified-native-receipt")
        throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
      const target = targets.get(value.targetProjectId);
      const source = issuers.get(value.task.id);
      if (!target || !source) denied();
      sourceExecutions.set(
        JSON.stringify([value.sourcePin, value.task.id]),
        managerPeerExecutionRef({ proposal: value.task.proposal, generation: 0 }),
      );
      return {
        sourceIssuer: { principalId: "human-source", generation: source! },
        targetPrincipal: { principalId: "paired-target", generation: target! },
        assertCurrent: () => {
          if (
            targets.get(value.targetProjectId) !== target ||
            issuers.get(value.task.id) !== source
          )
            denied();
        },
      };
    },
    async currentTarget(grant) {
      const current = targets.get(grant.binding.targetProjectId);
      if (current !== grant.receipt.targetPrincipal.generation) denied();
      return {
        assertCurrent: () => {
          if (targets.get(grant.binding.targetProjectId) !== current) denied();
        },
      };
    },
    async currentSource(grant) {
      if (offline) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      const current = issuers.get(grant.binding.sourceTaskId);
      if (current !== grant.receipt.sourceIssuer.generation) denied();
      return {
        assertCurrent: () => {
          if (offline || issuers.get(grant.binding.sourceTaskId) !== current) denied();
        },
      };
    },
    async currentExecution(grant) {
      return service.getCurrentExecutionObservation(grant.binding.grantId);
    },
    async execute(grant, payload, authority) {
      authority.assertCurrent();
      executeCount += 1;
      if (fault) throw new Error("Unknown dispatch acknowledgement");
      return {
        kind: payload.operation === "cancel" ? "cancelled" : "accepted",
        taskId: grant.binding.targetTaskId,
      };
    },
    async readEvidence(grant, payload, authority) {
      authority.assertCurrent();
      readCount += 1;
      await readHook?.();
      if (customEvidence) return customEvidence;
      if (payload.operation === "selectedKnowledge")
        return {
          kind: "knowledge",
          sources: [
            {
              ...selectedEvidence(grant.binding.targetProjectId),
            },
          ],
        };
      return {
        kind: "status",
        taskId: grant.binding.targetTaskId,
        taskRevision: readCount,
        resultRevision: 1,
        state: "working",
        deliverables: [],
      };
    },
    suspended,
    async assertEvidenceCurrent(_grant, _payload, _evidence, authority) {
      authority.assertCurrent();
    },
  };
  if (options.missingExecute) delete ports.execute;
  if (options.missingRead) delete ports.readEvidence;
  let store = new ManagerPeerStore(file);
  const create = () =>
    createManagerPeerService({
      store,
      proof: targetProof,
      ports,
      hostId: "target",
      publicPin: targetPin,
      now: () => now,
    });
  let service = create();
  disposals.push(() => {
    service.close();
    store.close();
    removeTempDirSync(directory);
  });
  async function enroll(project = "project") {
    return service.enroll(envelope(sourcePin, targetPin, project), {
      nativeHumanApproval: "verified-native-receipt",
    });
  }
  async function request(
    binding: ManagerPeerBinding,
    payload: ManagerPeerPayload,
    requestId = "request",
    socket: object = {},
  ) {
    const challenge = service.issueChallenge(
      socket,
      managerPeerChallengeRequest(binding, requestId, payload),
    );
    const proof = await sourceProof.prove(challenge);
    const handle = await service.admit(socket, proof);
    return service.execute(handle, payload);
  }
  return {
    get store() {
      return store;
    },
    get service() {
      return service;
    },
    ports,
    sourceProof,
    sourceKeys,
    targetProof,
    sourcePin,
    targetPin,
    file,
    enroll,
    request,
    targets,
    issuers,
    suspended,
    advance: (ms: number) => {
      now += ms;
    },
    offline: (value: boolean) => {
      offline = value;
    },
    fault: (value: boolean) => {
      fault = value;
    },
    hook: (value: () => void | Promise<void>) => {
      readHook = value;
    },
    evidence: (value: ManagerPeerEvidence) => {
      customEvidence = value;
    },
    counts: () => ({ executeCount, readCount }),
    restart: () => {
      service.close();
      store.close();
      store = new ManagerPeerStore(file);
      service = create();
    },
  };
}

type LeaseFixture = ReturnType<typeof fixture>;

async function admitLeaseRequest(
  f: LeaseFixture,
  binding: ManagerPeerBinding,
  payload: ManagerPeerPayload,
  requestId: string,
  socket: object,
) {
  const challenge = f.service.issueChallenge(
    socket,
    managerPeerChallengeRequest(binding, requestId, payload),
  );
  const handle = await f.service.admit(socket, await f.sourceProof.prove(challenge));
  return { handle, challenge };
}

function holdLeaseAuthority(
  f: LeaseFixture,
  boundary: "currentTarget" | "currentSource",
  grantId: string,
) {
  let release!: () => void;
  let enter!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const entered = new Promise<void>((resolve) => {
    enter = resolve;
  });
  let held = false;
  const hold = async (grant: { binding: ManagerPeerBinding }) => {
    if (held || grant.binding.grantId !== grantId) return;
    held = true;
    enter();
    await waiting;
  };
  if (boundary === "currentTarget") {
    const original = f.ports.currentTarget.bind(f.ports);
    f.ports.currentTarget = async (...args) => {
      const actual = await original(...args);
      await hold(args[0]);
      return actual;
    };
  } else {
    const original = f.ports.currentSource.bind(f.ports);
    f.ports.currentSource = async (...args) => {
      const actual = await original(...args);
      await hold(args[0]);
      return actual;
    };
  }
  return { entered, release };
}

function leaseRequestOutcome(request: Promise<ManagerPeerResult>) {
  return request.then(
    (result) => ({ result, code: undefined }),
    (error: unknown) => ({
      result: undefined,
      code: error instanceof ManagerPeerError ? error.code : "unexpected_native_error",
    }),
  );
}

function leaseContinuation(f: LeaseFixture, binding: ManagerPeerBinding) {
  try {
    f.service.assertContinuationCurrent(binding.grantId);
    return { current: true, code: undefined };
  } catch (error) {
    return {
      current: false,
      code: error instanceof ManagerPeerError ? error.code : "unexpected_native_error",
    };
  }
}

describe("Manager peer native-key proof and task admission", () => {
  it("requires a verified source execution header and never guesses generation zero from the enrolled proposal", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const socket = {};
    const payload = { operation: "status" as const };
    const old = f.service.issueChallenge(
      socket,
      nativeChallengeRequest(binding, "missing-native-ref", payload),
    );
    const handle = await f.service.admit(socket, await f.sourceProof.prove(old));
    await expect(f.service.execute(handle, payload)).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
    const result = await f.request(binding, payload, "verified-zero");
    expect(result.execution).toEqual(sourceExecutions.get(sourceKey(binding)));
    const current = { generation: 1, planDigest: "d".repeat(64) };
    sourceExecutions.set(sourceKey(binding), current);
    await expect(f.request(binding, payload, "omitted-positive")).rejects.toMatchObject({
      code: "MANAGER_PEER_PROOF_INVALID",
    });
    expect(
      (await f.request(binding, { ...payload, execution: current }, "explicit-positive")).execution,
    ).toEqual(current);
  });
  it("MAC binds source plan refs, and actual derived-key boundary mutation denies only the affected task", async () => {
    const f = fixture();
    const a = await f.enroll();
    const b = await f.enroll("other");
    const payload = { operation: "status" as const };
    const challenge = f.service.issueChallenge(
      {},
      managerPeerChallengeRequest(a, "native-plan-proof", payload),
    );
    const proof = await f.sourceProof.prove(challenge);
    expect(
      await f.targetProof.verify(challenge, {
        ...proof,
        execution: { generation: 1, planDigest: "d".repeat(64) },
      }),
    ).toBe(false);
    const expected = sourceExecutions.get(sourceKey(a))!;
    const source = createManagerPeerProofPort({
      hostId: "source",
      publicPin: f.sourcePin,
      assertSourceTaskCurrent: () => ({
        assertCurrent: () => {
          if (!f.issuers.has(a.sourceTaskId)) denied();
        },
      }),
      assertSourceOperationCurrent: () => ({
        assertCurrent: () => {
          if (managerPeerDigest(sourceExecutions.get(sourceKey(a))) !== managerPeerDigest(expected))
            denied();
        },
      }),
      async derivePeerSharedKey(pin) {
        const key = deriveSharedKey(f.sourceKeys.secretKey, importPublicKey(pin));
        await Promise.resolve();
        sourceExecutions.set(sourceKey(a), { generation: 1, planDigest: "d".repeat(64) });
        return key;
      },
    });
    await expect(source.prove(challenge)).rejects.toMatchObject({
      code: "MANAGER_PEER_ACCESS_DENIED",
    });
    expect((await f.request(b, payload, "unaffected-native-ref")).state).toBe("completed");
  });
  it("knowledge-only grants deny execution association/plan/retirement and missing retirement owner cannot cause effects", async () => {
    const f = fixture();
    const binding = await f.service.enroll(sourceOnlyEnvelope(f.sourcePin, f.targetPin), {
      nativeHumanApproval: "verified-native-receipt",
    });
    const execution = sourceExecutions.get(sourceKey(binding))!;
    const payloads: ManagerPeerPayload[] = [
      { operation: "associateExecution", execution },
      { operation: "applyExecutionPlan", execution, packetDigest: "a".repeat(64) },
      {
        operation: "retireDelegation",
        execution,
        packetDigest: "a".repeat(64),
        terminalDigest: "b".repeat(64),
      },
    ];
    for (const payload of payloads)
      await expect(f.request(binding, payload, payload.operation)).rejects.toMatchObject({
        code: "MANAGER_PEER_SCOPE_INVALID",
      });
    const work = await f.enroll("other");
    const ref = sourceExecutions.get(sourceKey(work))!;
    await expect(
      f.request(
        work,
        {
          operation: "retireDelegation",
          execution: ref,
          packetDigest: "a".repeat(64),
          terminalDigest: "b".repeat(64),
        },
        "native-terminal-missing",
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_UNAVAILABLE" });
    expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
  });
  it("persists a selected-source-only read grant without local work and rechecks authority after daemon restart", async () => {
    const f = fixture();
    const selected = sourceOnlyEnvelope(f.sourcePin, f.targetPin);
    const approved = structuredClone(selected);
    const binding = await f.service.enroll(selected, {
      nativeHumanApproval: "verified-native-receipt",
    });
    expect(f.store.get(binding.grantId)!.enrollment).toEqual(approved);
    expect(f.counts().executeCount).toBe(0);
    f.restart();
    const result = await f.request(
      binding,
      { operation: "selectedKnowledge", sourceIds: ["selected"] },
      "selected-after-main-close",
    );
    expect(result.evidence).toEqual({ kind: "knowledge", sources: [selectedEvidence("project")] });
    expect(f.counts().executeCount).toBe(0);
    expect(f.store.get(binding.grantId)!.enrollment).toEqual(approved);
    f.targets.delete("project");
    await expect(
      f.request(
        binding,
        { operation: "selectedKnowledge", sourceIds: ["selected"] },
        "revoked-input",
      ),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("admits no native task or worker mutations on a source-only grant, even with a valid task proof", async () => {
    // The synthetic source operation fence is permissive only to exercise target denial with real crypto.
    const f = fixture({ allowReviewProof: true });
    const binding = await f.service.enroll(sourceOnlyEnvelope(f.sourcePin, f.targetPin), {
      nativeHumanApproval: "verified-native-receipt",
    });
    const requests: ManagerPeerPayload[] = [
      { operation: "acceptSubgraph", stepIds: ["step"] },
      { operation: "resumeSubgraph", stepIds: ["step"] },
      {
        operation: "acceptReview",
        attemptId: "foreign-review",
        resultRevision: 1,
        packetDigest: "a".repeat(64),
      },
      {
        operation: "resumeReview",
        attemptId: "source-only-review-resume",
        resultRevision: 0,
        packetDigest: "a".repeat(64),
      },
      { operation: "cancel", reason: "Foreign task cancellation" },
      { operation: "status" },
      { operation: "outputContent", deliverableIds: ["output"] },
      { operation: "outputBytes", deliverableId: "output", offset: 0, maxBytes: 1 },
      {
        operation: "reviewEvidence",
        attemptId: "foreign-review",
        resultRevision: 1,
        deliverableIds: ["output"],
      },
    ];
    for (const [index, payload] of requests.entries())
      await expect(f.request(binding, payload, `denied-${index}`)).rejects.toMatchObject({
        code: "MANAGER_PEER_SCOPE_INVALID",
      });
    expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
  });
  it("restricts source-only knowledge/discovery to exact selected scope and keeps unrelated B work current", async () => {
    const f = fixture();
    const binding = await f.service.enroll(sourceOnlyEnvelope(f.sourcePin, f.targetPin), {
      nativeHumanApproval: "verified-native-receipt",
    });
    await expect(
      f.request(
        binding,
        { operation: "selectedKnowledge", sourceIds: ["unselected"] },
        "unselected",
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    expect(f.counts().readCount).toBe(0);
    const proposal = f.store.get(binding.grantId)!.enrollment.task.proposal;
    f.evidence({
      kind: "discovery",
      projects: [
        {
          hostId: "target",
          projectId: "project",
          workspaceId: "workspace-project",
          name: "Input A",
          hostName: "A",
          revision: 1,
          description: "Selected input",
          sources: proposal.sources,
        },
      ],
    });
    expect((await f.request(binding, { operation: "discover" }, "source-discovery")).state).toBe(
      "completed",
    );
    f.evidence({
      kind: "discovery",
      projects: [
        {
          hostId: "target",
          projectId: "project",
          workspaceId: "workspace-project",
          name: "Input A",
          revision: 1,
          description: "Selected input",
          sources: [{ ...proposal.sources[0]!, id: "foreign" }],
        },
      ],
    });
    await expect(
      f.request(binding, { operation: "discover" }, "foreign-discovery"),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const b = await f.enroll("other");
    f.evidence({ kind: "accepted", taskId: b.targetTaskId });
    f.targets.delete("project");
    expect(
      (await f.request(b, { operation: "acceptSubgraph", stepIds: ["step"] }, "b-work")).state,
    ).toBe("completed");
  });
  it("does not enroll an unselected source-only placement or rewrite its immutable approval", async () => {
    const f = fixture();
    const missing = sourceOnlyEnvelope(f.sourcePin, f.targetPin);
    missing.task.proposal.sources = [];
    missing.task.proposal.sourceEvidence = [];
    await expect(
      f.service.enroll(missing, { nativeHumanApproval: "verified-native-receipt" }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const wrong = sourceOnlyEnvelope(f.sourcePin, f.targetPin);
    wrong.task.proposal.sources[0]!.workspaceId = "unapproved-workspace";
    await expect(
      f.service.enroll(wrong, { nativeHumanApproval: "verified-native-receipt" }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
  });
  it("uses real Curve25519 shared keys and HMAC; proof binds every admission field", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const challenge = f.service.issueChallenge(
      {},
      managerPeerChallengeRequest(binding, "request", { operation: "status" }),
    );
    const proof = await f.sourceProof.prove(challenge);
    expect(await f.targetProof.verify(challenge, proof)).toBe(true);
    expect(
      await f.targetProof.verify(
        { ...challenge, nonce: Buffer.alloc(32, 1).toString("base64") },
        proof,
      ),
    ).toBe(false);
    const fields = [
      "sourceTaskId",
      "proposalDigest",
      "envelopeDigest",
      "resourcesDigest",
      "sourcePin",
      "targetPin",
      "sourceHostId",
      "targetHostId",
      "targetProjectId",
      "targetWorkspaceId",
      "targetTaskId",
      "grantId",
    ] as const;
    for (const field of fields) {
      let value = "different";
      if (field.endsWith("Digest")) value = "f".repeat(64);
      if (field.endsWith("Pin")) value = Buffer.alloc(32, 7).toString("base64");
      const modified = { ...proof, binding: { ...binding, [field]: value } };
      expect(await f.targetProof.verify(challenge, modified)).toBe(false);
    }
    expect(
      await f.targetProof.verify(challenge, { ...proof, binding: { ...binding, generation: 2 } }),
    ).toBe(false);
    expect(await f.targetProof.verify(challenge, { ...proof, operation: "cancel" })).toBe(false);
    expect(await f.targetProof.verify(challenge, { ...proof, requestId: "another" })).toBe(false);
    expect(await f.targetProof.verify(challenge, { ...proof, payloadDigest: "f".repeat(64) })).toBe(
      false,
    );
    expect(await f.targetProof.verify(challenge, { ...proof, mac: "f".repeat(64) })).toBe(false);
  });
  it("never authorizes wire approval metadata, a spoofed target pin or unselected placement", async () => {
    const f = fixture();
    const value = envelope(f.sourcePin, f.targetPin);
    await expect(
      f.service.enroll(value, { nativeHumanApproval: "wire-approved" }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_APPROVAL_REQUIRED" });
    await expect(
      f.service.enroll(
        { ...value, approved: true },
        { nativeHumanApproval: "verified-native-receipt" },
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_INVALID_REQUEST" });
    await expect(
      f.service.enroll(
        { ...value, targetPin: Buffer.alloc(32, 3).toString("base64") },
        { nativeHumanApproval: "verified-native-receipt" },
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_ACCESS_DENIED" });
    await expect(
      f.service.enroll(
        { ...value, targetProjectId: "private" },
        { nativeHumanApproval: "verified-native-receipt" },
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const target = value.task.proposal.steps[0]!;
    await expect(
      f.service.enroll(
        {
          ...value,
          task: { ...value.task, proposal: { ...value.task.proposal, steps: [target, target] } },
        },
        { nativeHumanApproval: "verified-native-receipt" },
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
  });
  it("denies stale asynchronous enrollment at its final synchronous native receipt fence", async () => {
    const f = fixture();
    const original = f.ports.verifyEnrollment;
    f.ports.verifyEnrollment = async (...args) => {
      const receipt = await original(...args);
      f.targets.delete("project");
      return receipt;
    };
    await expect(f.enroll()).rejects.toMatchObject({ code: "MANAGER_PEER_ACCESS_DENIED" });
  });
  it("consumes a socket challenge even on a bad proof; cannot reuse on another socket", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const socket = {};
    const challenge = f.service.issueChallenge(
      socket,
      managerPeerChallengeRequest(binding, "request", { operation: "status" }),
    );
    const proof = await f.sourceProof.prove(challenge);
    await expect(f.service.admit({}, proof)).rejects.toMatchObject({ code: "MANAGER_PEER_REPLAY" });
    await expect(f.service.admit(socket, { ...proof, mac: "f".repeat(64) })).rejects.toMatchObject({
      code: "MANAGER_PEER_PROOF_INVALID",
    });
    await expect(f.service.admit(socket, proof)).rejects.toMatchObject({
      code: "MANAGER_PEER_REPLAY",
    });
    expect(f.counts().readCount).toBe(0);
  });
  it("denies expired challenges and consumes an opaque admission before payload parsing", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const socket = {};
    const challenge = f.service.issueChallenge(
      socket,
      managerPeerChallengeRequest(binding, "request", { operation: "status" }),
    );
    const proof = await f.sourceProof.prove(challenge);
    f.advance(5000);
    await expect(f.service.admit(socket, proof)).rejects.toMatchObject({
      code: "MANAGER_PEER_EXPIRED",
    });
    const fresh = f.service.issueChallenge(
      socket,
      managerPeerChallengeRequest(binding, "request", { operation: "status" }),
    );
    const handle = await f.service.admit(socket, await f.sourceProof.prove(fresh));
    await expect(
      f.service.execute(handle, { operation: "readFile", path: "/private" }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_INVALID_REQUEST" });
    await expect(f.service.execute(handle, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_REPLAY",
    });
  });
  it("denies expiry during asynchronous verification and a payload digest substitution", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const socket = {};
    const original = f.targetProof.verify;
    f.targetProof.verify = async (...args) => {
      const verified = await original(...args);
      f.advance(5000);
      return verified;
    };
    const challenge = f.service.issueChallenge(
      socket,
      managerPeerChallengeRequest(binding, "request", { operation: "status" }),
    );
    await expect(
      f.service.admit(socket, await f.sourceProof.prove(challenge)),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_EXPIRED" });
    f.targetProof.verify = original;
    const fresh = f.service.issueChallenge(
      socket,
      managerPeerChallengeRequest(binding, "request", {
        operation: "cancel",
        reason: "Stop this task",
      }),
    );
    const handle = await f.service.admit(socket, await f.sourceProof.prove(fresh));
    await expect(
      f.service.execute(handle, { operation: "cancel", reason: "Different request" }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_PROOF_INVALID" });
    expect(f.counts().executeCount).toBe(0);
  });
  it("blocks nonselected source/step operations before any host adapter runs", async () => {
    const f = fixture();
    const binding = await f.enroll();
    await expect(
      f.request(binding, { operation: "selectedKnowledge", sourceIds: ["not-selected"] }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    await expect(
      f.request(binding, { operation: "acceptSubgraph", stepIds: ["other-step"] }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
    expect(
      (await f.request(binding, { operation: "selectedKnowledge", sourceIds: ["selected"] }))
        .evidence?.kind,
    ).toBe("knowledge");
  });
  it("source proof cannot be minted without its live task fence or with a replaced host key", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const challenge = f.service.issueChallenge(
      {},
      managerPeerChallengeRequest(binding, "request", { operation: "status" }),
    );
    const missing = createManagerPeerProofPort({
      hostId: "source",
      publicPin: f.sourcePin,
      derivePeerSharedKey: () => new Uint8Array(32),
    });
    await expect(missing.prove(challenge)).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    const replaced = generateKeyPair();
    const wrongKey = createManagerPeerProofPort({
      hostId: "source",
      publicPin: f.sourcePin,
      derivePeerSharedKey: (pin) => deriveSharedKey(replaced.secretKey, importPublicKey(pin)),
      assertSourceTaskCurrent: () => ({ assertCurrent() {} }),
      assertSourceOperationCurrent: () => ({
        assertCurrent() {
          if (
            managerPeerDigest(sourceExecutions.get(sourceKey(binding))) !==
            managerPeerDigest(challenge.execution)
          )
            denied();
        },
      }),
    });
    expect(await f.targetProof.verify(challenge, await wrongKey.prove(challenge))).toBe(false);
    f.issuers.delete(binding.sourceTaskId);
    await expect(f.sourceProof.prove(challenge)).rejects.toMatchObject({
      code: "MANAGER_PEER_ACCESS_DENIED",
    });
  });
});

describe("issuer lease admission overlap", () => {
  it("same-socket pending renewal preserves the installed bounded native proof until replacement validates", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const socket = {};
    const originalSource = f.ports.currentSource.bind(f.ports);
    f.ports.currentSource = async (...args) => {
      const actual = await originalSource(...args);
      return {
        assertCurrent() {
          actual.assertCurrent();
          args[2].assertCurrent();
        },
      };
    };
    await f.request(binding, { operation: "issuerLease" }, "same-installed", socket);
    f.advance(1000);
    const payload = { operation: "issuerLease" as const };
    const next = await admitLeaseRequest(f, binding, payload, "same-pending", socket);
    const gate = holdLeaseAuthority(f, "currentSource", binding.grantId);
    const pending = leaseRequestOutcome(f.service.execute(next.handle, payload));
    try {
      await gate.entered;
      expect(f.service.getVerifiedChallenge(socket, binding.grantId)?.requestId).toBe(
        "same-pending",
      );
      expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
      expect(f.suspended).not.toHaveBeenCalled();
      gate.release();
      expect((await pending).result?.state).toBe("completed");
      f.advance(4000); // The original installed proof has expired; the validated replacement has not.
      expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
      expect(f.suspended).not.toHaveBeenCalled();
      f.advance(1000);
      expect(leaseContinuation(f, binding)).toEqual({
        current: false,
        code: "MANAGER_PEER_EXPIRED",
      });
      expect(f.suspended).toHaveBeenCalledTimes(1);
    } finally {
      gate.release();
      await pending;
    }
  });

  it("a superseded same-socket pending read is denied without clearing the independently validated replacement", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const socket = {};
    await f.request(binding, { operation: "issuerLease" }, "same-old-installed", socket);
    const payload = { operation: "status" as const };
    const old = await admitLeaseRequest(f, binding, payload, "same-old-pending", socket);
    const gate = holdLeaseAuthority(f, "currentTarget", binding.grantId);
    const pending = leaseRequestOutcome(f.service.execute(old.handle, payload));
    try {
      await gate.entered;
      expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
      expect(
        (await f.request(binding, { operation: "issuerLease" }, "same-new-proof", socket)).state,
      ).toBe("completed");
      gate.release();
      expect((await pending).code).toBe("MANAGER_PEER_REVOKED");
      expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
      expect(f.suspended).not.toHaveBeenCalled();
      expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
    } finally {
      gate.release();
      await pending;
    }
  });

  it("a valid MAC with a changed same-generation Source digest is denied without replacing the native frontier", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const socket = {};
    const zero = sourceExecutions.get(sourceKey(binding))!;
    await f.request(binding, { operation: "issuerLease" }, "digest-installed", socket);
    const changed = { ...zero, planDigest: "c".repeat(64) };
    sourceExecutions.set(sourceKey(binding), changed);
    await expect(
      f.request(
        binding,
        { operation: "issuerLease", execution: changed },
        "digest-changed",
        socket,
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
    expect(f.service.getCurrentExecutionObservation(binding.grantId).execution).toEqual(zero);
    expect(f.suspended).not.toHaveBeenCalled();
    expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
  });

  it.each(["currentTarget", "currentSource"] as const)(
    "keeps independently verified data and heartbeat current while data awaits %s",
    async (boundary) => {
      const f = fixture();
      const binding = await f.enroll();
      const dataSocket = {};
      const heartbeatSocket = {};
      const payload = { operation: "status" as const };
      const data = await admitLeaseRequest(f, binding, payload, "overlap-data", dataSocket);
      const gate = holdLeaseAuthority(f, boundary, binding.grantId);
      const pending = leaseRequestOutcome(f.service.execute(data.handle, payload));
      try {
        await gate.entered;
        const heartbeat = await f.request(
          binding,
          { operation: "issuerLease" },
          "overlap-heartbeat",
          heartbeatSocket,
        );
        expect(heartbeat.state).toBe("completed");
        gate.release();
        const observed = await pending;
        const current = leaseContinuation(f, binding);
        const diagnostic = JSON.stringify({
          dataCode: observed.code,
          dataState: observed.result?.state,
          heartbeatState: heartbeat.state,
          current,
          suspended: f.suspended.mock.calls.length,
          counts: f.counts(),
        });
        expect(observed.result?.state, diagnostic).toBe("completed");
        expect(current, diagnostic).toEqual({ current: true, code: undefined });
        expect(f.suspended, diagnostic).not.toHaveBeenCalled();
        expect(f.service.getVerifiedChallenge(dataSocket, binding.grantId)?.requestId).toBe(
          "overlap-data",
        );
        expect(f.service.getVerifiedChallenge(heartbeatSocket, binding.grantId)?.requestId).toBe(
          "overlap-heartbeat",
        );
        await expect(f.service.execute(data.handle, payload)).rejects.toMatchObject({
          code: "MANAGER_PEER_REPLAY",
        });
        expect(f.counts()).toEqual({ executeCount: 0, readCount: 1 });
      } finally {
        gate.release();
        await pending;
      }
    },
  );

  it("uses the consumed data socket and challenge when a later heartbeat proof already exists", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const dataSocket = {};
    const heartbeatSocket = {};
    const observations: Array<{ requestId: string; data: boolean; heartbeat: boolean }> = [];
    const source = f.ports.currentSource.bind(f.ports);
    f.ports.currentSource = async (...args) => {
      observations.push({
        requestId: args[2].challenge.requestId,
        data: args[1] === dataSocket,
        heartbeat: args[1] === heartbeatSocket,
      });
      return source(...args);
    };
    const payload = { operation: "status" as const };
    const data = await admitLeaseRequest(f, binding, payload, "own-data-proof", dataSocket);
    await f.request(binding, { operation: "issuerLease" }, "other-proof", heartbeatSocket);
    const actual = await f.service.execute(data.handle, payload);
    expect(actual.state).toBe("completed");
    expect(observations, JSON.stringify(observations)).toContainEqual({
      requestId: "own-data-proof",
      data: true,
      heartbeat: false,
    });
    expect(f.service.getVerifiedChallenge(dataSocket, binding.grantId)?.challengeId).toBe(
      data.challenge.challengeId,
    );
    await expect(f.service.execute(data.handle, payload)).rejects.toMatchObject({
      code: "MANAGER_PEER_REPLAY",
    });
  });

  it("an expired older renewal cannot clear a newer still-valid heartbeat lease", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const payload = { operation: "status" as const };
    const data = await admitLeaseRequest(f, binding, payload, "expiry-old", {});
    const gate = holdLeaseAuthority(f, "currentSource", binding.grantId);
    const pending = leaseRequestOutcome(f.service.execute(data.handle, payload));
    try {
      await gate.entered;
      f.advance(4000);
      const heartbeat = await f.request(binding, { operation: "issuerLease" }, "expiry-fresh");
      expect(heartbeat.state).toBe("completed");
      f.advance(1001);
      gate.release();
      const observed = await pending;
      const current = leaseContinuation(f, binding);
      const diagnostic = JSON.stringify({
        oldCode: observed.code,
        current,
        suspended: f.suspended.mock.calls.length,
      });
      expect(observed.code, diagnostic).toBe("MANAGER_PEER_EXPIRED");
      expect(current, diagnostic).toEqual({ current: true, code: undefined });
      expect(f.suspended, diagnostic).not.toHaveBeenCalled();
      expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
    } finally {
      gate.release();
      await pending;
    }
  });

  it("older successful validation cannot shorten the newer proof deadline or reuse its longer expiry", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const binding = await f.enroll();
    const payload = { operation: "status" as const };
    const oldSocket = {};
    const data = await admitLeaseRequest(f, binding, payload, "deadline-old", oldSocket);
    const gate = holdLeaseAuthority(f, "currentTarget", binding.grantId);
    const pending = leaseRequestOutcome(f.service.execute(data.handle, payload));
    try {
      await gate.entered;
      f.advance(1000);
      await vi.advanceTimersByTimeAsync(1000);
      await f.request(binding, { operation: "issuerLease" }, "deadline-fresh");
      gate.release();
      const observed = await pending;
      const diagnostic = JSON.stringify({
        oldCode: observed.code,
        oldState: observed.result?.state,
        suspended: f.suspended.mock.calls.length,
      });
      expect(observed.result?.state, diagnostic).toBe("completed");
      f.advance(4000);
      await vi.advanceTimersByTimeAsync(4000);
      expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
      expect(f.suspended).not.toHaveBeenCalled();
      expect(() => f.service.getVerifiedChallenge(oldSocket, binding.grantId)).toThrowError(
        expect.objectContaining({ code: "MANAGER_PEER_EXPIRED" }),
      );
      f.advance(1000);
      await vi.advanceTimersByTimeAsync(1000);
      expect(leaseContinuation(f, binding)).toEqual({
        current: false,
        code: "MANAGER_PEER_EXPIRED",
      });
      expect(f.suspended).toHaveBeenCalledTimes(1);
    } finally {
      gate.release();
      await pending;
    }
  });

  it("held generation-zero proof cannot downgrade or remove a newly verified generation-one lease", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const zero = sourceExecutions.get(sourceKey(binding))!;
    const payload = { operation: "status" as const, execution: zero };
    const data = await admitLeaseRequest(f, binding, payload, "old-zero", {});
    const gate = holdLeaseAuthority(f, "currentTarget", binding.grantId);
    const pending = leaseRequestOutcome(f.service.execute(data.handle, payload));
    try {
      await gate.entered;
      const one = { generation: 1, planDigest: "d".repeat(64) };
      sourceExecutions.set(sourceKey(binding), one);
      const heartbeat = await f.request(
        binding,
        { operation: "issuerLease", execution: one },
        "fresh-one",
      );
      expect(heartbeat.execution).toEqual(one);
      gate.release();
      const observed = await pending;
      const current = leaseContinuation(f, binding);
      const diagnostic = JSON.stringify({
        oldCode: observed.code,
        current,
        suspended: f.suspended.mock.calls.length,
      });
      expect(observed.code, diagnostic).toBe("MANAGER_PEER_SCOPE_INVALID");
      expect(current, diagnostic).toEqual({ current: true, code: undefined });
      expect(f.service.getCurrentExecutionObservation(binding.grantId).execution).toEqual(one);
      expect(f.suspended, diagnostic).not.toHaveBeenCalled();
      expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
    } finally {
      gate.release();
      await pending;
    }
  });

  it.each(["issuer", "target", "grant"] as const)(
    "current %s revocation during a held renewal denies A and preserves independent B",
    async (revocation) => {
      const f = fixture();
      const a = await f.enroll();
      const b = await f.enroll("other");
      await f.request(a, { operation: "issuerLease" }, "revoke-a-before");
      await f.request(b, { operation: "issuerLease" }, "revoke-b-before");
      const payload = { operation: "status" as const };
      const data = await admitLeaseRequest(f, a, payload, "revoke-a-held", {});
      const gate = holdLeaseAuthority(f, "currentTarget", a.grantId);
      const pending = leaseRequestOutcome(f.service.execute(data.handle, payload));
      try {
        await gate.entered;
        if (revocation === "issuer") f.issuers.delete(a.sourceTaskId);
        else if (revocation === "target") f.targets.delete(a.targetProjectId);
        else f.service.revoke(a.grantId);
        gate.release();
        const observed = await pending;
        expect(observed.code).toBe(
          revocation === "grant" ? "MANAGER_PEER_REVOKED" : "MANAGER_PEER_ACCESS_DENIED",
        );
        expect(leaseContinuation(f, a).current).toBe(false);
        expect(leaseContinuation(f, b)).toEqual({ current: true, code: undefined });
        expect(f.suspended.mock.calls.map(([grant]) => grant.binding.grantId)).toEqual([a.grantId]);
        expect((await f.request(b, { operation: "status" }, "revoke-b-control")).state).toBe(
          "completed",
        );
        expect(f.counts()).toEqual({ executeCount: 0, readCount: 1 });
      } finally {
        gate.release();
        await pending;
      }
    },
  );

  it("disconnecting an older data socket cannot remove the newer heartbeat lease", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const dataSocket = {};
    const heartbeatSocket = {};
    await f.request(binding, { operation: "issuerLease" }, "disconnect-old", dataSocket);
    await f.request(binding, { operation: "issuerLease" }, "disconnect-new", heartbeatSocket);
    f.service.disconnect(dataSocket);
    expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
    expect(f.service.getVerifiedChallenge(heartbeatSocket, binding.grantId)?.requestId).toBe(
      "disconnect-new",
    );
    expect(f.suspended).not.toHaveBeenCalled();
    expect(() =>
      f.service.issueChallenge(
        dataSocket,
        managerPeerChallengeRequest(binding, "disconnected", { operation: "status" }),
      ),
    ).toThrowError(expect.objectContaining({ code: "MANAGER_PEER_REVOKED" }));
  });

  it("current lease-owner disconnect and real proof expiry suspend only affected A", async () => {
    const f = fixture();
    const a = await f.enroll();
    const b = await f.enroll("other");
    const ownerSocket = {};
    await f.request(a, { operation: "issuerLease" }, "owner-a", ownerSocket);
    await f.request(b, { operation: "issuerLease" }, "owner-b");
    f.service.disconnect(ownerSocket);
    expect(leaseContinuation(f, a)).toEqual({ current: false, code: "MANAGER_PEER_EXPIRED" });
    expect(leaseContinuation(f, b)).toEqual({ current: true, code: undefined });
    expect(f.suspended.mock.calls.map(([grant]) => grant.binding.grantId)).toEqual([a.grantId]);
    await f.request(a, { operation: "issuerLease" }, "fresh-owner-a");
    f.advance(4000);
    await f.request(b, { operation: "issuerLease" }, "fresh-owner-b");
    f.advance(1000);
    expect(leaseContinuation(f, a)).toEqual({ current: false, code: "MANAGER_PEER_EXPIRED" });
    expect(leaseContinuation(f, b)).toEqual({ current: true, code: undefined });
    expect(f.suspended.mock.calls.map(([grant]) => grant.binding.grantId)).toEqual([
      a.grantId,
      a.grantId,
    ]);
  });
});

describe("Manager peer scoped leases, delivery and persistence", () => {
  it("retains mixed actual host manifests and permits readAt-only rereads while denying changed B evidence", async () => {
    const f = fixture();
    const enrollment = envelope(f.sourcePin, f.targetPin);
    const selected = enrollment.task.proposal.sources[0]!;
    const b = { ...selectedEvidence("project"), manifestRevision: 2 };
    enrollment.task.proposal.sourceEvidence = [
      b,
      { ...selectedEvidence("other"), sourceId: "source-a", hostId: "source", manifestRevision: 1 },
    ];
    enrollment.task.proposal.sources.push({
      ...selected,
      id: "source-a",
      hostId: "source",
      projectId: "other",
      workspaceId: "workspace-other",
      path: "a.md",
    });
    const binding = await f.service.enroll(enrollment, {
      nativeHumanApproval: "verified-native-receipt",
    });
    f.evidence({ kind: "knowledge", sources: [{ ...b, readAt: "2026-10-13T15:00:00.000Z" }] });
    const result = await f.request(
      binding,
      { operation: "selectedKnowledge", sourceIds: ["selected"] },
      "mixed-revs",
    );
    expect(result.evidence?.kind).toBe("knowledge");
    if (result.evidence?.kind !== "knowledge") throw new Error();
    expect(result.evidence.sources[0]?.manifestRevision).toBe(2);
    f.evidence({ kind: "knowledge", sources: [{ ...b, manifestRevision: 3 }] });
    await expect(
      f.request(binding, { operation: "selectedKnowledge", sourceIds: ["selected"] }, "changed-b"),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    f.evidence({ kind: "knowledge", sources: [{ ...b, digest: "f".repeat(64) }] });
    await expect(
      f.request(
        binding,
        { operation: "selectedKnowledge", sourceIds: ["selected"] },
        "changed-b-content",
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
  });
  it("delivers bounded chunks of an actual associated file and denies unknown output IDs before bytes", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const file = path.join(path.dirname(f.file), "output.bin");
    const saved = Uint8Array.from({ length: 1048607 }, (_, index) => index % 251);
    writeFileSync(file, saved);
    const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
    let reads = 0;
    f.ports.readEvidence = async (_grant, payload, authority) => {
      authority.assertCurrent();
      if (payload.operation !== "outputBytes" || payload.deliverableId !== "associated-output")
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      reads += 1;
      const bytes = readFileSync(file);
      const end = Math.min(payload.offset + payload.maxBytes, bytes.length);
      return {
        kind: "bytes",
        deliverableId: payload.deliverableId,
        revision: "actual-file-snapshot",
        digest: sha(bytes),
        totalBytes: bytes.length,
        offset: payload.offset,
        bytesBase64: bytes.subarray(payload.offset, end).toString("base64"),
        availability: "available",
        eof: end === bytes.length,
      };
    };
    f.ports.assertEvidenceCurrent = async (_grant, _payload, evidence, authority) => {
      authority.assertCurrent();
      if (evidence.kind !== "bytes" || sha(readFileSync(file)) !== evidence.digest)
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    };
    await expect(
      f.request(binding, {
        operation: "outputBytes",
        deliverableId: "unselected",
        offset: 0,
        maxBytes: 524288,
      }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    expect(reads).toBe(0);
    const assembled: Buffer[] = [];
    for (let offset = 0; offset < saved.length; offset += 524288) {
      const result = await f.request(
        binding,
        { operation: "outputBytes", deliverableId: "associated-output", offset, maxBytes: 524288 },
        `chunk-${offset}`,
      );
      expect(result.evidence?.kind).toBe("bytes");
      if (result.evidence?.kind !== "bytes") throw new Error();
      expect(result.evidence.digest).toBe(sha(saved));
      expect(result.evidence.totalBytes).toBe(saved.length);
      assembled.push(Buffer.from(result.evidence.bytesBase64, "base64"));
    }
    expect(Buffer.concat(assembled)).toEqual(Buffer.from(saved));
    expect(reads).toBe(3);
  });
  it("denies swapped IDs, over-budget chunks, noncanonical bytes and output drift at the final real-file fence", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const payload = {
      operation: "outputBytes" as const,
      deliverableId: "output",
      offset: 0,
      maxBytes: 2,
    };
    const base = {
      kind: "bytes" as const,
      deliverableId: "output",
      revision: "revision",
      digest: "a".repeat(64),
      totalBytes: 2,
      offset: 0,
      bytesBase64: Buffer.from("ok").toString("base64"),
      availability: "available" as const,
      eof: true,
    };
    const variants = [
      { ...base, deliverableId: "foreign" },
      { ...base, offset: 1 },
      { ...base, bytesBase64: Buffer.from("big").toString("base64") },
      { ...base, bytesBase64: "b2t=" },
      { ...base, availability: "denied" as const },
      { ...base, eof: false },
    ];
    for (let index = 0; index < variants.length; index++) {
      f.evidence(variants[index]!);
      await expect(f.request(binding, payload, `invalid-${index}`)).rejects.toMatchObject({
        code: "MANAGER_PEER_SCOPE_INVALID",
      });
    }
    f.evidence(base);
    f.ports.assertEvidenceCurrent = async () => {
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    };
    await expect(f.request(binding, payload, "changed-after-read")).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
    f.targets.delete("project");
    await expect(f.request(binding, payload, "revoked-byte-read")).rejects.toMatchObject({
      code: "MANAGER_PEER_ACCESS_DENIED",
    });
  });
  it.each([
    ["before the result is stored", 1],
    ["after the result is stored", 2],
  ])("refuses evidence when the awaited final fence rejects %s", async (_label, refusedCall) => {
    const f = fixture();
    const binding = await f.enroll();
    let calls = 0;
    f.ports.assertEvidenceCurrent = async () => {
      await new Promise((resolve) => setImmediate(resolve));
      calls += 1;
      if (calls === refusedCall) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    };
    await expect(f.request(binding, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_REVOKED",
    });
    expect(calls).toBe(refusedCall);
  });
  it("refuses evidence when the lane is revoked while the final fence is awaited", async () => {
    const f = fixture();
    const binding = await f.enroll();
    f.ports.assertEvidenceCurrent = async () => {
      await new Promise((resolve) => setImmediate(resolve));
      f.targets.delete("project");
    };
    await expect(f.request(binding, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_ACCESS_DENIED",
    });
  });
  it("requires the actual final evidence fence and cannot silently renew an expired verified source proof", async () => {
    const f = fixture();
    const binding = await f.enroll();
    delete f.ports.assertEvidenceCurrent;
    await expect(f.request(binding, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    const socket = {};
    await f.request(binding, { operation: "issuerLease" }, "lease", socket);
    expect(f.service.getVerifiedChallenge(socket, binding.grantId)?.operation).toBe("issuerLease");
    f.advance(5000);
    await expect(f.service.refreshIssuerLease(binding.grantId)).rejects.toMatchObject({
      code: "MANAGER_PEER_EXPIRED",
    });
    expect(() => f.service.assertContinuationCurrent(binding.grantId)).toThrow();
  });
  it("keeps scoped persisted source-task revocation independent and running reservations survive crash uncertainty", async () => {
    const f = fixture();
    const a = await f.enroll();
    const b = await f.enroll("other");
    const payload = { operation: "acceptSubgraph" as const, stepIds: ["step"] };
    const header = managerPeerChallengeRequest(b, "crashed-before-reply", payload);
    const reserved = f.store.reserve(
      b,
      header.requestId,
      header.operation,
      header.payloadDigest,
    ).reservation;
    f.restart();
    f.service.revokeAffected({ sourceHostId: a.sourceHostId, sourceTaskId: a.sourceTaskId });
    expect(f.store.get(a.grantId)?.state).toBe("revoked");
    expect(f.store.get(b.grantId)?.state).toBe("active");
    const result = await f.request(b, payload, header.requestId);
    expect(result.state).toBe("uncertain");
    expect(result.reservationId).toBe(reserved.id);
    expect(f.counts().executeCount).toBe(0);
  });
  it("read-only reconciliation can resolve a known native association without another dispatch", async () => {
    const f = fixture();
    const binding = await f.enroll();
    f.fault(true);
    const payload = { operation: "acceptSubgraph" as const, stepIds: ["step"] };
    const first = await f.request(binding, payload);
    f.fault(false);
    f.ports.reconcile = async (grant, _payload, authority) => {
      authority.assertCurrent();
      return { kind: "accepted", taskId: grant.binding.targetTaskId };
    };
    const resolved = await f.request(binding, payload);
    expect(resolved.state).toBe("completed");
    expect(resolved.reservationId).toBe(first.reservationId);
    expect(f.counts().executeCount).toBe(1);
  });
  it("accepts nonempty enrolled local step subsets while denying duplicates and foreign IDs", async () => {
    const f = fixture();
    const value = envelope(f.sourcePin, f.targetPin);
    value.task.proposal.steps.push({
      ...value.task.proposal.steps[0]!,
      id: "later-step",
      dependencyIds: ["step"],
    });
    const binding = await f.service.enroll(value, {
      nativeHumanApproval: "verified-native-receipt",
    });
    expect(
      (await f.request(binding, { operation: "acceptSubgraph", stepIds: ["step"] }, "first-subset"))
        .state,
    ).toBe("completed");
    expect(
      (
        await f.request(
          binding,
          { operation: "acceptSubgraph", stepIds: ["later-step"] },
          "later-subset",
        )
      ).state,
    ).toBe("completed");
    const duplicate = { operation: "acceptSubgraph" as const, stepIds: ["step", "step"] };
    const socket = {};
    const challenge = f.service.issueChallenge(socket, {
      ...managerPeerChallengeRequest(binding, "duplicate", {
        operation: "acceptSubgraph",
        stepIds: ["step"],
      }),
      payloadDigest: managerPeerDigest(duplicate),
    });
    const handle = await f.service.admit(socket, await f.sourceProof.prove(challenge));
    await expect(f.service.execute(handle, duplicate)).rejects.toMatchObject({
      code: "MANAGER_PEER_INVALID_REQUEST",
    });
    await expect(
      f.request(binding, { operation: "acceptSubgraph", stepIds: ["foreign"] }, "foreign"),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    expect(f.counts().executeCount).toBe(2);
  });
  it("retains actual SQLite grant/task/reservation IDs across reopen and lost acknowledgement", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const first = await f.request(binding, { operation: "acceptSubgraph", stepIds: ["step"] });
    expect(first.state).toBe("completed");
    f.restart();
    expect(await f.enroll()).toEqual(binding);
    expect(() => f.service.assertContinuationCurrent(binding.grantId)).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_EXPIRED" }),
    );
    const replay = await f.request(binding, { operation: "acceptSubgraph", stepIds: ["step"] });
    expect(replay).toEqual(first);
    expect(f.counts().executeCount).toBe(1);
    expect(readFileSync(f.file).subarray(0, 16).toString()).toBe("SQLite format 3\0");
  });
  it("delegates a proof-bound resume subset once and retains exact reservation identity across SQLite reopen", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const payload = { operation: "resumeSubgraph" as const, stepIds: ["step"] };
    const first = await f.request(binding, payload, "resume-selected-step");
    expect(first).toMatchObject({
      state: "completed",
      operation: "resumeSubgraph",
      targetTaskId: binding.targetTaskId,
    });
    f.restart();
    expect(await f.request(binding, payload, "resume-selected-step")).toEqual(first);
    expect(f.counts().executeCount).toBe(1);
    await expect(
      f.request(binding, { ...payload, stepIds: ["foreign"] }, "foreign-resume"),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_SCOPE_INVALID" });
    const duplicate = { ...payload, stepIds: ["step", "step"] };
    const socket = {};
    const challenge = f.service.issueChallenge(socket, {
      ...managerPeerChallengeRequest(binding, "duplicate-resume", payload),
      payloadDigest: managerPeerDigest(duplicate),
    });
    const admitted = await f.service.admit(socket, await f.sourceProof.prove(challenge));
    await expect(f.service.execute(admitted, duplicate)).rejects.toMatchObject({
      code: "MANAGER_PEER_INVALID_REQUEST",
    });
    expect(f.counts().executeCount).toBe(1);
  });
  it("never re-executes an unknown resume acknowledgement and preserves unrelated issuer B continuation", async () => {
    const f = fixture();
    const a = await f.enroll();
    const b = await f.enroll("other");
    const payload = { operation: "resumeSubgraph" as const, stepIds: ["step"] };
    f.fault(true);
    const first = await f.request(b, payload, "unknown-resume");
    expect(first.state).toBe("uncertain");
    f.restart();
    f.fault(false);
    expect(await f.request(b, payload, "unknown-resume")).toEqual(first);
    expect(f.counts().executeCount).toBe(1);
    f.service.revokeAffected({ sourceHostId: a.sourceHostId, sourceTaskId: a.sourceTaskId });
    await expect(f.request(a, payload, "revoked-resume")).rejects.toMatchObject({
      code: "MANAGER_PEER_REVOKED",
    });
    expect((await f.request(b, { operation: "issuerLease" }, "b-current")).state).toBe("completed");
  });
  it("requires concrete resume adapters and a native source review-operation fence", async () => {
    const f = fixture({ missingExecute: true });
    const binding = await f.enroll();
    await expect(
      f.request(binding, { operation: "resumeSubgraph", stepIds: ["step"] }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_UNAVAILABLE" });
    await expect(
      f.request(
        binding,
        {
          operation: "resumeReview",
          attemptId: "review",
          resultRevision: 1,
          packetDigest: "a".repeat(64),
        },
        "unsigned-review-resume",
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_UNAVAILABLE" });
    expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
  });
  it("rechecks native resume-review preparation after asynchronous actual shared-key derivation", async () => {
    const f = fixture();
    const binding = await f.enroll();
    let prepared = true;
    const signer = createManagerPeerProofPort({
      hostId: "source",
      publicPin: f.sourcePin,
      assertSourceTaskCurrent(currentBinding) {
        const issuer = f.issuers.get(currentBinding.sourceTaskId);
        return {
          assertCurrent() {
            if (!issuer || f.issuers.get(currentBinding.sourceTaskId) !== issuer) denied();
          },
        };
      },
      assertSourceOperationCurrent: () => ({
        assertCurrent() {
          if (!prepared) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        },
      }),
      async derivePeerSharedKey(targetPin) {
        await Promise.resolve();
        const shared = deriveSharedKey(f.sourceKeys.secretKey, importPublicKey(targetPin));
        prepared = false;
        return shared;
      },
    });
    const challenge = {
      ...managerPeerChallengeRequest(binding, "revoke-during-derive", {
        operation: "resumeReview",
        attemptId: "review",
        resultRevision: 1,
        packetDigest: "a".repeat(64),
      }),
      challengeId: "actual-crypto-resume-challenge",
      nonce: Buffer.alloc(32, 1).toString("base64"),
      issuedAt: 100000,
      expiresAt: 105000,
    };
    await expect(signer.prove(challenge)).rejects.toMatchObject({ code: "MANAGER_PEER_REVOKED" });
  });
  it("unknown dispatch never launches again after reconnect/restart; identity and status remain available", async () => {
    const f = fixture();
    const binding = await f.enroll();
    f.fault(true);
    const first = await f.request(binding, { operation: "acceptSubgraph", stepIds: ["step"] });
    expect(first.state).toBe("uncertain");
    f.restart();
    f.fault(false);
    const replay = await f.request(binding, { operation: "acceptSubgraph", stepIds: ["step"] });
    expect(replay).toEqual(first);
    expect(f.counts().executeCount).toBe(1);
    const status = await f.request(binding, { operation: "status" }, "status-after-unknown");
    expect(status.targetTaskId).toBe(first.targetTaskId);
    expect(status.evidence?.kind).toBe("status");
  });
  it("request IDs cannot be reused for another operation or payload; read replays re-read current evidence", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const first = await f.request(binding, { operation: "status" });
    const second = await f.request(binding, { operation: "status" });
    expect(second.reservationId).toBe(first.reservationId);
    expect(second.evidence).not.toEqual(first.evidence);
    expect(f.counts().readCount).toBe(2);
    await expect(f.request(binding, { operation: "cancel", reason: "Stop" })).rejects.toMatchObject(
      { code: "MANAGER_PEER_REQUEST_CONFLICT" },
    );
    await f.request(binding, { operation: "cancel", reason: "Stop" }, "cancel");
    await expect(
      f.request(binding, { operation: "cancel", reason: "Another reason" }, "cancel"),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_REQUEST_CONFLICT" });
  });
  it("affected target/source reductions stop A while B stays authorized", async () => {
    const f = fixture();
    const a = await f.enroll();
    const b = await f.enroll("other");
    await f.request(a, { operation: "issuerLease" }, "lease-a");
    await f.request(b, { operation: "issuerLease" }, "lease-b");
    f.targets.delete("project");
    expect(() => f.service.assertContinuationCurrent(a.grantId)).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_ACCESS_DENIED" }),
    );
    expect(() => f.service.assertContinuationCurrent(b.grantId)).not.toThrow();
    expect((await f.request(b, { operation: "status" })).state).toBe("completed");
    f.issuers.delete("task-other");
    expect(() => f.service.assertContinuationCurrent(b.grantId)).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_ACCESS_DENIED" }),
    );
    expect(f.suspended).toHaveBeenCalledTimes(2);
  });
  it("a role/generation change, explicit revoke or source cancellation invalidates old proofs only for that grant", async () => {
    const f = fixture();
    const a = await f.enroll();
    const b = await f.enroll("other");
    f.targets.set("project", "reduced-role-generation");
    await expect(f.request(a, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_ACCESS_DENIED",
    });
    expect((await f.request(b, { operation: "status" })).state).toBe("completed");
    f.service.revoke(a.grantId);
    expect(f.store.get(a.grantId)?.binding.generation).toBe(2);
    expect(() =>
      f.service.issueChallenge({}, managerPeerChallengeRequest(a, "old", { operation: "status" })),
    ).toThrowError(expect.objectContaining({ code: "MANAGER_PEER_REVOKED" }));
    expect((await f.request(b, { operation: "status" }, "again")).state).toBe("completed");
  });
  it("disconnect/offline/lease expiry pause only affected continuation and a fresh proof reconnects", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const a = await f.enroll();
    const b = await f.enroll("other");
    const socket = {};
    await f.request(a, { operation: "issuerLease" }, "lease-a", socket);
    await f.request(b, { operation: "issuerLease" }, "lease-b");
    f.service.disconnect(socket);
    expect(() => f.service.assertContinuationCurrent(a.grantId)).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_EXPIRED" }),
    );
    expect(() => f.service.assertContinuationCurrent(b.grantId)).not.toThrow();
    await f.request(a, { operation: "issuerLease" }, "reconnect");
    f.offline(true);
    await expect(f.service.refreshIssuerLease(a.grantId)).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    expect(() => f.service.assertContinuationCurrent(a.grantId)).toThrow();
    f.offline(false);
    f.advance(5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(() => f.service.assertContinuationCurrent(b.grantId)).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_EXPIRED" }),
    );
    expect(f.suspended).toHaveBeenCalledTimes(3);
  });
  it("rechecks authority after the last evidence await and does not deliver stale retained passages", async () => {
    const f = fixture();
    const binding = await f.enroll();
    f.hook(() => {
      f.targets.delete("project");
    });
    await expect(
      f.request(binding, { operation: "selectedKnowledge", sourceIds: ["selected"] }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_ACCESS_DENIED" });
    expect(f.suspended).toHaveBeenCalledTimes(1);
  });
  it("a stale source reduction during target authority refresh cannot create a usable lease", async () => {
    const f = fixture();
    const binding = await f.enroll();
    const original = f.ports.currentTarget;
    f.ports.currentTarget = async (grant) => {
      const fence = await original(grant);
      f.issuers.delete(grant.binding.sourceTaskId);
      return fence;
    };
    await expect(f.request(binding, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_ACCESS_DENIED",
    });
    expect(() => f.service.assertContinuationCurrent(binding.grantId)).toThrow();
    expect(f.counts().readCount).toBe(0);
  });
  it("missing host execution/evidence adapters remain unavailable rather than qualified", async () => {
    const f = fixture({ missingExecute: true, missingRead: true });
    const binding = await f.enroll();
    await expect(
      f.request(binding, { operation: "acceptSubgraph", stepIds: ["step"] }),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_UNAVAILABLE" });
    await expect(f.request(binding, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    expect(f.counts()).toEqual({ executeCount: 0, readCount: 0 });
  });
  it("refuses source/output scope leaks from adapters and generic final text masquerading as evidence", async () => {
    const f = fixture();
    const binding = await f.enroll();
    f.evidence({ kind: "accepted", taskId: "foreign-task" });
    await expect(f.request(binding, { operation: "status" })).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
    f.evidence({ kind: "review", finalText: "passed" } as unknown as ManagerPeerEvidence);
    await expect(
      f.request(
        binding,
        {
          operation: "reviewEvidence",
          attemptId: "review",
          resultRevision: 1,
          deliverableIds: ["output"],
        },
        "review",
      ),
    ).rejects.toMatchObject({ code: "MANAGER_PEER_INVALID_REQUEST" });
  });
  it("bounds challenge accumulation and rejects oversized admission before crypto/operations", async () => {
    const f = fixture();
    const binding = await f.enroll();
    for (let index = 0; index < 256; index++)
      f.service.issueChallenge(
        {},
        managerPeerChallengeRequest(binding, `request-${index}`, { operation: "status" }),
      );
    expect(() =>
      f.service.issueChallenge(
        {},
        managerPeerChallengeRequest(binding, "overflow", { operation: "status" }),
      ),
    ).toThrowError(expect.objectContaining({ code: "MANAGER_PEER_UNAVAILABLE" }));
    expect(() =>
      f.service.issueChallenge(
        {},
        {
          ...managerPeerChallengeRequest(binding, "oversize", { operation: "status" }),
          padding: "x".repeat(4096),
        },
      ),
    ).toThrowError(expect.objectContaining({ code: "MANAGER_PEER_INVALID_REQUEST" }));
    f.advance(5000);
    expect(() =>
      f.service.issueChallenge(
        {},
        managerPeerChallengeRequest(binding, "fresh", { operation: "status" }),
      ),
    ).not.toThrow();
  });
  it("detects corrupted persisted grant bodies; close disposes leases and never grants post-close work", async () => {
    const f = fixture();
    const binding = await f.enroll();
    await f.request(binding, { operation: "issuerLease" });
    f.service.close();
    expect(f.suspended).toHaveBeenCalledTimes(1);
    expect(() =>
      f.service.issueChallenge(
        {},
        managerPeerChallengeRequest(binding, "closed", { operation: "status" }),
      ),
    ).toThrowError(expect.objectContaining({ code: "MANAGER_PEER_UNAVAILABLE" }));
    const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
      DatabaseSync: new (file: string) => {
        prepare(sql: string): { run(...args: unknown[]): void };
        close(): void;
      };
    };
    const db = new DatabaseSync(f.file);
    db.prepare("UPDATE manager_peer_grants SET body=? WHERE id=?").run("{broken", binding.grantId);
    db.close();
    expect(() => f.store.get(binding.grantId)).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_STORAGE_FAILED" }),
    );
  });
  it("denies an existing non-SQLite file instead of silently resetting durable identities", () => {
    const directory = createTempDirSync("amble-peer-invalid-", { cleanup: "manual" });
    disposals.push(() => removeTempDirSync(directory));
    const file = path.join(directory, "peer.sqlite");
    writeFileSync(file, "not a database");
    expect(() => new ManagerPeerStore(file)).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_STORAGE_FAILED" }),
    );
    expect(readFileSync(file).toString()).toBe("not a database");
  });
});

describe("issuer lease is dispatch liveness only", () => {
  const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const bytesPayload = {
    operation: "outputBytes" as const,
    deliverableId: "report",
    offset: 0,
    maxBytes: 524288,
  };

  /** A finished deliverable whose recorded revision and digest are fixed when it was produced. */
  function finishedOutput() {
    const f = fixture();
    const recorded = { revision: "revision-1", content: Buffer.from("finished report") };
    const actual = { ...recorded };
    f.ports.readEvidence = async (_grant, _payload, authority) => {
      authority.assertCurrent();
      return {
        kind: "bytes",
        deliverableId: "report",
        revision: actual.revision,
        digest: sha(actual.content),
        totalBytes: actual.content.length,
        offset: 0,
        bytesBase64: actual.content.toString("base64"),
        availability: "available",
        eof: true,
      };
    };
    f.ports.assertEvidenceCurrent = async (_grant, _payload, evidence, authority) => {
      authority.assertCurrent();
      if (
        evidence.kind !== "bytes" ||
        evidence.revision !== recorded.revision ||
        evidence.digest !== sha(recorded.content) ||
        sha(actual.content) !== evidence.digest
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    };
    return { f, actual, recorded };
  }

  async function expiredLease(f: LeaseFixture) {
    const binding = await f.enroll();
    await f.request(binding, { operation: "issuerLease" }, "lease");
    expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
    f.advance(5000);
    expect(leaseContinuation(f, binding)).toEqual({
      current: false,
      code: "MANAGER_PEER_EXPIRED",
    });
    return binding;
  }

  it("reads finished content after the lease expired while its recorded digest still matches", async () => {
    const { f, recorded } = finishedOutput();
    const binding = await expiredLease(f);
    const result = await f.request(binding, bytesPayload, "finished-read");
    expect(result.state).toBe("completed");
    if (result.evidence?.kind !== "bytes") throw new Error("expected bytes");
    expect(result.evidence.digest).toBe(sha(recorded.content));
    expect(Buffer.from(result.evidence.bytesBase64, "base64")).toEqual(recorded.content);
    // The read neither needed nor created a lease.
    expect(leaseContinuation(f, binding).code).toBe("MANAGER_PEER_EXPIRED");
  });

  it("refuses the same read once the recorded digest or revision no longer matches", async () => {
    const { f, actual } = finishedOutput();
    const binding = await expiredLease(f);
    actual.content = Buffer.from("changed after it finished");
    await expect(f.request(binding, bytesPayload, "changed-digest")).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
    actual.content = Buffer.from("finished report");
    actual.revision = "revision-2";
    await expect(f.request(binding, bytesPayload, "changed-revision")).rejects.toMatchObject({
      code: "MANAGER_PEER_SCOPE_INVALID",
    });
  });

  it("still refuses a finished read for a revoked grant or a removed target principal", async () => {
    const { f } = finishedOutput();
    const binding = await expiredLease(f);
    f.targets.delete("project");
    await expect(f.request(binding, bytesPayload, "target-removed")).rejects.toMatchObject({
      code: "MANAGER_PEER_ACCESS_DENIED",
    });
    f.targets.set("project", "target-generation");
    f.service.revoke(binding.grantId);
    await expect(f.request(binding, bytesPayload, "revoked")).rejects.toMatchObject({
      code: "MANAGER_PEER_REVOKED",
    });
  });

  it("never dispatches or mutates without a lease that can be proven, while finished reads continue", async () => {
    const { f } = finishedOutput();
    const binding = await expiredLease(f);
    f.offline(true); // The source issuer cannot be re-proven.
    await expect(
      f.request(binding, { operation: "cancel", reason: "Stop the work" }, "dispatch"),
    ).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    await expect(f.request(binding, { operation: "status" }, "live-state")).rejects.toMatchObject({
      code: "MANAGER_PEER_UNAVAILABLE",
    });
    expect(f.counts().executeCount).toBe(0);
    expect((await f.request(binding, bytesPayload, "still-finished")).state).toBe("completed");
    expect(f.counts().executeCount).toBe(0);
  });

  it("a slow native read outlasts the lease: dispatch is refused, the finished read is not", async () => {
    const { f } = finishedOutput();
    const binding = await f.enroll();
    const dispatch = { operation: "cancel" as const, reason: "Stop the work" };
    const socket = {};
    const next = await admitLeaseRequest(f, binding, dispatch, "slow-dispatch", socket);
    const gate = holdLeaseAuthority(f, "currentSource", binding.grantId);
    const pending = leaseRequestOutcome(f.service.execute(next.handle, dispatch));
    try {
      await gate.entered;
      f.advance(5000); // The native source read is still in flight; the lease window has passed.
      const read = await f.request(binding, bytesPayload, "read-during-slow-native");
      expect(read.state).toBe("completed");
      gate.release();
      expect((await pending).code).toBe("MANAGER_PEER_EXPIRED");
      expect(f.counts().executeCount).toBe(0);
    } finally {
      gate.release();
      await pending;
    }
  });

  it("a slow heartbeat re-proof retires the lane lease without making finished content unreadable", async () => {
    const { f } = finishedOutput();
    const binding = await f.enroll();
    const socket = {};
    await f.request(binding, { operation: "issuerLease" }, "lease", socket);
    const gate = holdLeaseAuthority(f, "currentTarget", binding.grantId);
    const refresh = f.service.refreshIssuerLease(binding.grantId).then(
      () => undefined,
      (error: unknown) => (error instanceof ManagerPeerError ? error.code : "unexpected"),
    );
    try {
      await gate.entered;
      f.advance(5000);
      expect((await f.request(binding, bytesPayload, "read-while-refreshing")).state).toBe(
        "completed",
      );
      gate.release();
      expect(await refresh).toBe("MANAGER_PEER_EXPIRED");
      expect((await f.request(binding, bytesPayload, "read-after-retire")).state).toBe("completed");
      expect(leaseContinuation(f, binding).code).toBe("MANAGER_PEER_EXPIRED");
    } finally {
      gate.release();
      await refresh;
    }
  });

  it("heartbeat refresh of a live lane is unchanged", async () => {
    const { f } = finishedOutput();
    const binding = await f.enroll();
    await f.request(binding, { operation: "issuerLease" }, "lease", {});
    f.advance(1500);
    await f.service.refreshIssuerLease(binding.grantId);
    expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
    f.advance(3499);
    expect(leaseContinuation(f, binding)).toEqual({ current: true, code: undefined });
    f.advance(1);
    expect(leaseContinuation(f, binding).code).toBe("MANAGER_PEER_EXPIRED");
  });
});
