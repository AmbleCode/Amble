import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { WebSocketServer } from "ws";
import {
  deriveSharedKey,
  exportPublicKey,
  generateKeyPair,
  importPublicKey,
} from "@getpaseo/relay/e2ee";
import { openPinnedEncryptedChannel } from "@getpaseo/client/owner-transport-node";
import { ManagerPeerEnrollmentSchema } from "@getpaseo/protocol/manager-peer";
import { describe, expect, it, vi } from "vitest";
import {
  attachOwnerLanChannel,
  RemoteOwnerAdmission,
} from "../../remote-routes/remote-access/index.js";
import { PairingSnapshot } from "../../pairing/client-identity/index.js";
import {
  createManagerPeerProofPort,
  createManagerPeerService,
  ManagerPeerStore,
} from "../manager-peer/index.js";
import { createManagerPeerClient, createManagerPeerDoor } from "./index.js";
import { managerPeerExecutionRef } from "../manager-peer-execution/index.js";
import { managerPeerDigest } from "../manager-peer/index.js";
import type { ManagerPeerExecutionRef } from "@getpaseo/protocol/manager-peer-execution-ref";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import { createManagerPeerConnections, ManagerPeerLinksStore } from "../manager-peer-host/index.js";
import type { ManagerPeerChannel } from "./index.js";
import {
  ManagerStore,
  ManagerService,
  ManagerError,
  ManagerExecutionPlanSchema,
  managerDigest,
  type ManagerAuthority,
} from "../manager/index.js";

async function fixture(uncertain = false, positiveGeneration = false, sourceManagerId?: string) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-manager-peer-wire-"));
  const sourceKeys = generateKeyPair();
  const targetKeys = generateKeyPair();
  const sourcePin = exportPublicKey(sourceKeys.publicKey);
  const targetPin = exportPublicKey(targetKeys.publicKey);
  let current = true;
  let execution: ManagerPeerExecutionRef;
  const assertCurrent = () => {
    if (!current) throw new Error("MANAGER_PEER_REVOKED");
  };
  const sourceProof = createManagerPeerProofPort({
    hostId: "source",
    publicPin: sourcePin,
    derivePeerSharedKey: (pin) => deriveSharedKey(sourceKeys.secretKey, importPublicKey(pin)),
    assertSourceTaskCurrent: () => ({ assertCurrent }),
    assertSourceOperationCurrent: (challenge) => ({
      assertCurrent() {
        assertCurrent();
        if (managerPeerDigest(challenge.execution) !== managerPeerDigest(execution))
          throw new Error("MANAGER_PEER_REVOKED");
      },
    }),
  });
  const targetProof = createManagerPeerProofPort({
    hostId: "target",
    publicPin: targetPin,
    derivePeerSharedKey: (pin) => deriveSharedKey(targetKeys.secretKey, importPublicKey(pin)),
  });
  const store = new ManagerPeerStore(path.join(directory, "tasks.sqlite"));
  const nativeContext = {};
  let executions = 0;
  const service = createManagerPeerService({
    hostId: "target",
    publicPin: targetPin,
    store,
    proof: targetProof,
    ports: {
      async verifyEnrollment(_input, context: object) {
        if (context !== nativeContext) throw new Error("MANAGER_PEER_APPROVAL_REQUIRED");
        return {
          sourceIssuer: { principalId: "source-human", generation: "source-grant" },
          targetPrincipal: { principalId: "target-human", generation: "target-grant" },
          assertCurrent,
        };
      },
      currentSource: async () => ({ assertCurrent }),
      currentExecution: async (grant) =>
        service.getCurrentExecutionObservation(grant.binding.grantId),
      currentTarget: async () => ({ assertCurrent }),
      async execute(grant) {
        executions++;
        if (uncertain) throw new Error("Native effect unknown");
        return { kind: "accepted", taskId: grant.binding.targetTaskId };
      },
      async readEvidence(grant) {
        return {
          kind: "status",
          taskId: grant.binding.targetTaskId,
          taskRevision: 0,
          resultRevision: 0,
          state: "queued",
          deliverables: [],
        };
      },
      async assertEvidenceCurrent(_grant, _payload, _evidence, authority) {
        assertCurrent();
        authority.assertCurrent();
      },
    },
  });
  const placement = { hostId: "target", projectId: "project", workspaceId: "workspace" };
  const resource = { provider: "claude", model: "configured-model" };
  const enrollment = ManagerPeerEnrollmentSchema.parse({
    version: 1,
    sourceHostId: "source",
    sourcePin,
    targetHostId: "target",
    targetPin,
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    task: {
      id: "source-task",
      managerId: sourceManagerId ?? "source-manager",
      request: "Create report",
      outcome: "Saved report",
      approved: {
        proposalRevision: 1,
        proposalDigest: "a".repeat(64),
        approvedAt: "2026-10-13T12:00:00Z",
        requestId: "human-approval",
      },
      proposal: {
        revision: 1,
        digest: "a".repeat(64),
        title: "Report",
        outcome: "Saved report",
        projects: [{ ...placement, name: "Project", hostName: "Target" }],
        teamId: "team",
        teamName: "Reports",
        teamPurpose: "Prepare report",
        sources: [],
        sourceEvidence: [],
        manifestRevision: 0,
        steps: [
          {
            ...placement,
            id: "write",
            specialistId: "writer",
            title: "Write report",
            objective: "Write report",
            resource,
            dependencyIds: [],
            dependencyFailure: "block",
            expectedOutputs: ["report.txt"],
            completionCriteria: ["Covers requested period"],
          },
        ],
        reviewer: {
          ...placement,
          specialistId: "reviewer",
          role: "Reviewer",
          resource,
          criteria: ["Verify content"],
        },
        limits: { maxConcurrentWorkers: 1, runningSeconds: null, reportedCostUsd: null },
        output: { ...placement, path: "report.txt" },
      },
    },
  });
  if (sourceManagerId) {
    const { digest: _oldDigest, ...body } = enrollment.task.proposal;
    enrollment.task.proposal.digest = managerDigest(body);
    enrollment.task.approved!.proposalDigest = enrollment.task.proposal.digest;
  }
  const binding = await service.enroll(enrollment, nativeContext);
  execution = managerPeerExecutionRef({ proposal: enrollment.task.proposal, generation: 0 });
  const repairedPlan = {
    version: 1 as const,
    generation: 1,
    proposalRevision: enrollment.task.proposal.revision,
    proposalDigest: enrollment.task.proposal.digest,
    reason: "Approved execution context transport control",
    steps: enrollment.task.proposal.steps,
    previousOutputsDigest: sourceManagerId ? managerDigest([]) : "c".repeat(64),
    requestId: "native-context-operation",
    inputDigest: sourceManagerId ? managerDigest("source-repair-control") : "d".repeat(64),
  };
  const repairedExecution = managerPeerExecutionRef({
    proposal: enrollment.task.proposal,
    generation: 1,
    plan: repairedPlan,
  });
  if (positiveGeneration) execution = repairedExecution;
  const privateEvidence = vi.fn(async () => {
    throw new Error("No correlated native task");
  });
  const door = createManagerPeerDoor(service, uncertain ? { privateEvidence } : undefined);
  const pairing = new PairingSnapshot(directory);
  const owner = new RemoteOwnerAdmission(pairing, "target");
  owner.setManagerPeerDoor(door);
  const ordinary = vi.fn();
  const fallback = vi.fn();
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0, maxPayload: 1024 * 1024 });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  server.on("connection", (socket) => {
    void attachOwnerLanChannel(socket, targetKeys, (encrypted) =>
      owner.attach(
        encrypted,
        async () => {
          ordinary();
        },
        (peer, raw) => {
          fallback(raw);
          peer.close(4003, "OWNER_ADMISSION_DENIED");
        },
      ),
    );
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unexpected test endpoint");
  const open = (pin = targetPin, signal?: AbortSignal) =>
    openPinnedEncryptedChannel(
      { serverId: "target", daemonPublicKeyB64: pin },
      `ws://127.0.0.1:${address.port}`,
      signal,
    );
  return {
    binding,
    enrollment,
    repairedPlan,
    directory,
    route: {
      offer: {
        serverId: "target",
        daemonPublicKeyB64: targetPin,
        relayEndpoint: `127.0.0.1:${address.port}`,
        relayUseTls: false,
      },
    },
    service,
    sourceProof,
    currentExecution: async () => {
      const captured = execution;
      return {
        execution: captured,
        assertCurrent() {
          assertCurrent();
          if (managerPeerDigest(captured) !== managerPeerDigest(execution))
            throw new Error("MANAGER_PEER_REVOKED");
        },
      };
    },
    advanceExecution: () => {
      execution = repairedExecution;
    },
    open,
    ordinary,
    fallback,
    privateEvidence,
    executions: () => executions,
    revoke: () => {
      current = false;
    },
    async close() {
      door.close();
      owner.close();
      service.close();
      store.close();
      pairing.close();
      for (const client of server.clients) client.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      const target = path.resolve(directory);
      if (
        path.dirname(target) !== path.resolve(os.tmpdir()) ||
        !path.basename(target).startsWith("amble-manager-peer-wire-")
      )
        throw new Error("Unexpected test cleanup");
      await rm(target, { recursive: true, force: true });
    },
  };
}

/** Real encrypted/proof transport; only closed-event delivery and proof await timing are controlled. */
async function connectionsFixture(input?: Awaited<ReturnType<typeof fixture>>) {
  const f = input ?? (await fixture());
  const links = new ManagerPeerLinksStore(
    path.join(f.directory, "links.sqlite"),
    f.binding.sourceHostId,
    f.binding.sourcePin,
  );
  links.saveLink(f.binding, f.route);
  const link = links.get(f.binding.grantId)!;
  const channels: ManagerPeerChannel[] = [];
  const delayedClosed: Array<() => void> = [];
  const changed = vi.fn();
  let holdHeartbeat = false;
  let releaseHeartbeat = () => {};
  let heartbeatHeld = false;
  let holdOpening = false;
  let releaseOpening = () => {};
  let openingHeld = false;
  const connections = createManagerPeerConnections({
    links,
    currentExecution: f.currentExecution,
    assertTaskCurrent() {},
    changed,
    async prove(challenge) {
      if (holdHeartbeat && challenge.operation === "issuerLease") {
        holdHeartbeat = false;
        heartbeatHeld = true;
        await new Promise<void>((resolve) => {
          releaseHeartbeat = resolve;
        });
      }
      return f.sourceProof.prove(challenge);
    },
    async open(_link, signal) {
      const channel = await f.open(undefined, signal);
      channels.push(channel);
      if (holdOpening) {
        holdOpening = false;
        openingHeld = true;
        await new Promise<void>((resolve) => {
          releaseOpening = resolve;
        });
      }
      return {
        send: (bytes) => channel.send(bytes),
        message: (listener) => channel.message(listener),
        closed: (listener) =>
          channel.closed((code) => {
            delayedClosed.push(() => listener(code));
          }),
        close: () => channel.close(),
      };
    },
  });
  return {
    ...f,
    connections,
    links,
    link,
    channels,
    changed,
    delayedClosed,
    holdHeartbeat: () => {
      holdHeartbeat = true;
    },
    heartbeatHeld: () => heartbeatHeld,
    releaseHeartbeat: () => releaseHeartbeat(),
    holdOpening: () => {
      holdOpening = true;
    },
    openingHeld: () => openingHeld,
    releaseOpening: () => releaseOpening(),
    async close() {
      releaseHeartbeat();
      releaseOpening();
      connections.close();
      links.close();
      await f.close();
    },
  };
}

/** Real Source metadata guards; the existing peer fixture still owns native/proof unit ports. */
async function sourceServiceConnectionsFixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-manager-source-metadata-"));
  const store = new ManagerStore(path.join(directory, "source.sqlite"), "source");
  let service: ManagerService | undefined;
  let wire: Awaited<ReturnType<typeof fixture>> | undefined;
  let connection: Awaited<ReturnType<typeof connectionsFixture>> | undefined;
  let releaseCurrent = () => {};
  const close = async () => {
    releaseCurrent();
    let failure: unknown = null;
    try {
      if (connection) await connection.close();
      else await wire?.close();
    } catch (error) {
      failure = error;
    } finally {
      service?.dispose();
      store.close();
    }
    const target = path.resolve(directory);
    if (
      path.dirname(target) !== path.resolve(os.tmpdir()) ||
      !path.basename(target).startsWith("amble-manager-source-metadata-")
    )
      throw new Error("Unexpected Source metadata cleanup");
    await rm(target, { recursive: true, force: true });
    if (failure) throw failure;
  };
  try {
    const identity = store.bindResolution(
      store.beginResolution(store.reserveResolution({ kind: "host" }, "owner").record),
      { agentId: "source-parent", workspaceId: "chats" },
    );
    const transport = await fixture(false, false, identity.id);
    wire = transport;
    const principal = {
      principalKey: "owner",
      principalId: "source-human",
      authorityKey: "source-grant",
      durable: true as const,
    };
    let principalRevoked = false;
    const actor: ManagerAuthority = {
      requestId: "actual-source-observation",
      principalKey: "owner",
      durablePrincipal: principal,
      origin: "continuation",
      assertCurrent() {
        if (principalRevoked) throw new ManagerError("MANAGER_ACCESS_DENIED");
      },
      assertScope(scope) {
        if (scope.kind !== "host") throw new ManagerError("MANAGER_ACCESS_DENIED");
      },
      async recheck() {
        this.assertCurrent();
      },
    };
    const unavailable = async () => {
      throw new Error("Source metadata test must not allocate, initialize or inspect native work");
    };
    const owner = new ManagerService({
      store,
      resolveProject: unavailable,
      allocateHost: unavailable,
      inspectManager: unavailable,
      inspectPlacement: unavailable,
      assertDeliveryCurrent: (_manager, _tasks, authority) => authority.assertCurrent(),
    });
    service = owner;
    const task = transport.enrollment.task;
    store.mutateTask(
      { managerId: identity.id, principalKey: "owner", requestId: "seed-source-approval" },
      { action: "trusted-unit-approval" },
      () => ({
        version: 1,
        principalKey: "owner",
        durablePrincipal: principal,
        authorityKey: principal.authorityKey,
        approvedEnvelope: task.proposal,
        task: {
          ...task,
          revision: 0,
          state: "in_review",
          resultRevision: 0,
          deliverables: [],
          createdAt: task.approved!.approvedAt,
          updatedAt: task.approved!.approvedAt,
        },
      }),
    );
    const stored = () => {
      const current = store.getTask(task.id, "owner");
      if (!current) throw new Error("Missing Source fixture task");
      return current;
    };
    // Trusted metadata CAS isolates the guard predicate; this is not adaptApproved/native acceptance.
    const transition = (
      key: string,
      changes: Partial<ManagerTask>,
      plan?: ReturnType<typeof ManagerExecutionPlanSchema.parse>,
    ) => {
      const before = stored();
      return store.mutateTask(
        { managerId: identity.id, principalKey: "owner", requestId: key },
        { action: "trusted-unit-progress", changes, plan },
        () => {
          const current = stored();
          if (current.task.revision !== before.task.revision)
            throw new ManagerError("MANAGER_REVISION_CONFLICT");
          return {
            ...current,
            ...(plan ? { executionPlan: plan } : {}),
            task: {
              ...current.task,
              ...changes,
              revision: current.task.revision + 1,
              updatedAt: new Date().toISOString(),
            },
          };
        },
      );
    };
    let capturesBeforeHold = 0;
    let entered = () => {};
    let held: Promise<void> | undefined;
    const actual = await connectionsFixture({
      ...transport,
      async currentExecution() {
        if (capturesBeforeHold > 0 && --capturesBeforeHold === 0) {
          entered();
          await held;
        }
        // Same production owner as Source's port, after its controlled authority await.
        return owner.getEffectiveExecution(task.id, actor);
      },
    });
    connection = actual;
    return {
      ...actual,
      stored,
      transition,
      capture: () => owner.getEffectiveExecution(task.id, actor),
      holdRequestObservation() {
        // The first capture selects the cached connection; the second is client.currentExecution.
        capturesBeforeHold = 2;
        held = new Promise<void>((resolve) => {
          releaseCurrent = resolve;
        });
        return new Promise<void>((resolve) => {
          entered = resolve;
        });
      },
      releaseCurrent: () => releaseCurrent(),
      commitPlan() {
        const plan = ManagerExecutionPlanSchema.parse(transport.repairedPlan);
        transition(
          "commit-source-plan",
          {
            state: "queued",
            executionGeneration: plan.generation,
            resultRevision: stored().task.resultRevision + 1,
            review: undefined,
          },
          plan,
        );
        // The proof fixture observes the same actual stored plan, never an independent test ref.
        transport.advanceExecution();
        expect(owner.getEffectiveExecution(task.id, actor).execution).toEqual(
          managerPeerExecutionRef({ proposal: task.proposal, generation: plan.generation, plan }),
        );
      },
      revokePrincipal() {
        principalRevoked = true;
        transport.revoke();
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

describe("Manager real Source execution lifetime", () => {
  it("keeps actual review settlement current across the request observation await", async () => {
    const f = await sourceServiceConnectionsFixture();
    try {
      const previous = await f.connections.request(f.link, "source-before-review", {
        operation: "status",
      });
      const before = f.capture();
      const entered = f.holdRequestObservation();
      const pending = f.connections.request(f.link, "source-review-progress", {
        operation: "status",
      });
      await entered;
      f.transition("settle-source-review", {
        state: "needs_input",
        resultRevision: 1,
        review: {
          attemptId: "actual-negative-review",
          resultRevision: 1,
          status: "needs_rework",
          outputDigests: [],
          summary: "Revise the report",
        },
      });
      f.releaseCurrent();
      const response = await pending;
      response.assertCurrent();
      previous.assertCurrent();
      before.assertCurrent();
      expect(f.capture().execution).toEqual(before.execution);
      expect(f.stored().task.review?.status).toBe("needs_rework");
      expect(f.channels).toHaveLength(2);
      expect(f.executions()).toBe(0);
    } finally {
      await f.close();
    }
  });

  it("pins the execution-ref conflict at a real plan commit and recovers only a fresh successor", async () => {
    const f = await sourceServiceConnectionsFixture();
    try {
      const previous = await f.connections.request(f.link, "source-before-plan", {
        operation: "status",
      });
      const before = f.capture();
      const ownerBefore = f.stored();
      const entered = f.holdRequestObservation();
      const pending = f.connections.request(f.link, "source-held-old-plan", {
        operation: "status",
      });
      const rejected = pending.then(
        () => undefined,
        (error: unknown) => error,
      );
      await entered;
      f.commitPlan();
      const ownerAfter = f.stored();
      const identity = (value: typeof ownerBefore) =>
        managerDigest([
          value.task.managerId,
          value.task.request,
          value.task.outcome,
          value.task.approved,
          value.durablePrincipal,
        ]);
      expect(identity(ownerAfter)).toBe(identity(ownerBefore));
      expect(["cancelled", "complete", "failed", "uncertain"]).not.toContain(ownerAfter.task.state);
      expect(f.capture().execution.generation).toBe(1);
      expect(before.execution.generation).toBe(0);
      f.releaseCurrent();
      const failure = await rejected;
      expect(failure).toMatchObject({ code: "MANAGER_REVISION_CONFLICT" });
      expect((failure as Error).stack).toContain("connections.ts");
      expect((failure as Error).stack).toContain("manager/service.ts");
      expect(() => before.assertCurrent()).toThrow("MANAGER_REVISION_CONFLICT");

      const successor = await f.connections.request(f.link, "source-fresh-plan", {
        operation: "status",
      });
      successor.assertCurrent();
      expect(successor.result.execution).toEqual(f.capture().execution);
      expect(previous.assertCurrent).toThrow();
      expect(previous.assertObservationCurrent).toThrow("MANAGER_PEER_EXPIRED");
      expect(f.channels).toHaveLength(4);
      expect(f.executions()).toBe(0);
    } finally {
      await f.close();
    }
  });

  it.each(["principal", "grant", "cancelled"] as const)(
    "denies actual Source %s withdrawal during the request observation await",
    async (kind) => {
      const f = await sourceServiceConnectionsFixture();
      try {
        await f.connections.request(f.link, "source-before-withdrawal", {
          operation: "status",
        });
        const entered = f.holdRequestObservation();
        const pending = f.connections.request(f.link, "source-held-withdrawal", {
          operation: "status",
        });
        const denied = expect(pending).rejects.toThrow();
        await entered;
        if (kind === "principal") f.revokePrincipal();
        else if (kind === "grant") f.links.withdrawGrant(f.binding.grantId);
        else f.transition("cancel-source-task", { state: "cancelled" });
        f.releaseCurrent();
        await denied;
        expect(f.executions()).toBe(0);
        expect(f.ordinary).not.toHaveBeenCalled();
        expect(f.fallback).not.toHaveBeenCalled();
      } finally {
        await f.close();
      }
    },
  );
});

describe("Manager connection execution lifetimes", () => {
  it("keeps native observation lifetime separate from Source metadata and denies replacement or withdrawal", async () => {
    const f = await connectionsFixture();
    try {
      const original = await f.connections.request(f.link, "observation-before-repair", {
        operation: "status",
      });
      original.assertCurrent();
      original.assertObservationCurrent();
      f.advanceExecution();
      expect(original.assertCurrent).toThrow("MANAGER_PEER_REVOKED");
      original.assertObservationCurrent();
      expect(f.channels).toHaveLength(2);
      expect(f.executions()).toBe(0);

      const successor = await f.connections.request(f.link, "observation-after-repair", {
        operation: "status",
      });
      expect(original.assertObservationCurrent).toThrow("MANAGER_PEER_EXPIRED");
      successor.assertCurrent();
      successor.assertObservationCurrent();
      f.links.withdrawGrant(f.binding.grantId);
      expect(successor.assertObservationCurrent).toThrow("MANAGER_PEER_REVOKED");
      expect(f.ordinary).not.toHaveBeenCalled();
      expect(f.fallback).not.toHaveBeenCalled();
      expect(f.executions()).toBe(0);
    } finally {
      await f.close();
    }
  });

  it("invalidates an old opening without letting its late completion close the successor", async () => {
    const f = await connectionsFixture();
    try {
      f.holdOpening();
      const oldRequest = f.connections.request(f.link, "held-old-opening", { operation: "status" });
      const denied = expect(oldRequest).rejects.toThrow();
      await vi.waitFor(() => expect(f.openingHeld()).toBe(true));
      f.advanceExecution();
      const successor = await f.connections.request(f.link, "new-opening", { operation: "status" });
      f.releaseOpening();
      await denied;
      successor.assertCurrent();
      expect(
        (await f.connections.request(f.link, "after-old-opening", { operation: "status" })).result
          .state,
      ).toBe("completed");
      expect(f.channels).toHaveLength(3);
      expect(f.executions()).toBe(0);
    } finally {
      await f.close();
    }
  });

  it("opens a new lifetime for the actual Source successor and ignores the old close callbacks", async () => {
    const f = await connectionsFixture();
    try {
      const previous = await f.connections.request(f.link, "before-repair", {
        operation: "status",
      });
      expect(f.channels).toHaveLength(2);
      f.advanceExecution();
      expect(previous.assertCurrent).toThrow("MANAGER_PEER_REVOKED");
      const successor = await f.connections.request(f.link, "after-repair", {
        operation: "status",
      });
      expect(successor.result.execution).toEqual((await f.currentExecution()).execution);
      expect(f.channels).toHaveLength(4);
      await vi.waitFor(() => expect(f.delayedClosed.length).toBeGreaterThanOrEqual(2));
      for (const deliver of f.delayedClosed.splice(0)) deliver();
      successor.assertCurrent();
      expect(
        (await f.connections.request(f.link, "same-successor", { operation: "status" })).result
          .state,
      ).toBe("completed");
      expect(f.channels).toHaveLength(4);
      expect(f.executions()).toBe(0);
    } finally {
      await f.close();
    }
  });

  it("does not let a late old-generation heartbeat failure retire its replacement", async () => {
    const f = await connectionsFixture();
    try {
      await f.connections.request(f.link, "before-held-renewal", { operation: "status" });
      f.holdHeartbeat();
      await vi.waitFor(() => expect(f.heartbeatHeld()).toBe(true), { timeout: 3000 });
      f.advanceExecution();
      const successor = await f.connections.request(f.link, "replace-held-renewal", {
        operation: "status",
      });
      f.releaseHeartbeat();
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      successor.assertCurrent();
      expect(
        (await f.connections.request(f.link, "after-late-renewal", { operation: "status" })).result
          .state,
      ).toBe("completed");
      expect(f.channels).toHaveLength(4);
      expect(f.executions()).toBe(0);
    } finally {
      await f.close();
    }
  });

  it("keeps the five-second lease denial and replaces an expired connection", async () => {
    const f = await connectionsFixture();
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      const previous = await f.connections.request(f.link, "before-expiry", {
        operation: "status",
      });
      clock.mockReturnValue(now + 5001);
      expect(previous.assertCurrent).toThrow("MANAGER_PEER_EXPIRED");
      expect(previous.assertObservationCurrent).toThrow("MANAGER_PEER_EXPIRED");
      const current = await f.connections.request(f.link, "after-expiry", { operation: "status" });
      current.assertCurrent();
      expect(f.channels).toHaveLength(4);
      await vi.waitFor(() => expect(f.delayedClosed.length).toBeGreaterThanOrEqual(2));
      for (const deliver of f.delayedClosed.splice(0)) deliver();
      current.assertCurrent();
    } finally {
      clock.mockRestore();
      await f.close();
    }
  });

  it("retires the current close and denies current link withdrawal without opening a fallback", async () => {
    const f = await connectionsFixture();
    try {
      const current = await f.connections.request(f.link, "current-lifetime", {
        operation: "status",
      });
      f.channels[0]!.close();
      await vi.waitFor(() => expect(f.delayedClosed.length).toBeGreaterThan(0));
      for (const deliver of f.delayedClosed.splice(0)) deliver();
      expect(current.assertCurrent).toThrow("MANAGER_PEER_EXPIRED");
      expect(current.assertObservationCurrent).toThrow("MANAGER_PEER_EXPIRED");
      f.links.withdrawGrant(f.binding.grantId);
      await expect(
        f.connections.request(f.link, "revoked-lifetime", { operation: "status" }),
      ).rejects.toThrow("MANAGER_PEER_REVOKED");
      expect(f.channels).toHaveLength(2);
      expect(f.ordinary).not.toHaveBeenCalled();
      expect(f.fallback).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  });
});

describe("encrypted Manager task-only wire", () => {
  it("carries the current positive Source ref in read headers and bodies without allocating work", async () => {
    const f = await fixture(false, true);
    const channel = await f.open();
    const client = createManagerPeerClient({
      channel,
      binding: f.binding,
      prove: f.sourceProof.prove,
      currentExecution: f.currentExecution,
      assertCurrent() {},
    });
    try {
      const observed = await f.currentExecution();
      const result = await client.request("positive-source-status", { operation: "status" });
      expect(result.state).toBe("completed");
      expect(result.execution).toEqual(observed.execution);
      expect(f.executions()).toBe(0);
      expect(f.ordinary).not.toHaveBeenCalled();
      expect(f.fallback).not.toHaveBeenCalled();
    } finally {
      client.close();
      await f.close();
    }
  });
  it("authenticates daemon task proof over pinned encryption, replays stable mutation once and retires on close", async () => {
    const f = await fixture();
    const channel = await f.open();
    const client = createManagerPeerClient({
      channel,
      binding: f.binding,
      prove: f.sourceProof.prove,
      currentExecution: f.currentExecution,
      assertCurrent() {},
    });
    try {
      const result = await client.request("accept-once", {
        operation: "acceptSubgraph",
        stepIds: ["write"],
      });
      expect(result.state).toBe("completed");
      expect(
        await client.request("accept-once", { operation: "acceptSubgraph", stepIds: ["write"] }),
      ).toEqual(result);
      expect(f.executions()).toBe(1);
      expect(f.ordinary).not.toHaveBeenCalled();
      expect(f.fallback).not.toHaveBeenCalled();
      client.close();
      const assertLease = () => f.service.assertContinuationCurrent(f.binding.grantId);
      await vi.waitFor(() => expect(assertLease).toThrow());
    } finally {
      client.close();
      await f.close();
    }
  });
  it("refuses an ordinary RPC after peer proof admission and current issuer withdrawal", async () => {
    const f = await fixture();
    const channel = await f.open();
    const client = createManagerPeerClient({
      channel,
      binding: f.binding,
      prove: f.sourceProof.prove,
      currentExecution: f.currentExecution,
      assertCurrent() {},
    });
    try {
      await client.request("status", { operation: "status" });
      const denied = new Promise<string>((resolve) => {
        channel.message((raw) => {
          if (typeof raw === "string") resolve(raw);
        });
      });
      await channel.send(
        JSON.stringify({
          type: "manager.request",
          requestId: "escape",
          input: { action: "resolve", scope: { kind: "host" } },
        }),
      );
      expect(await denied).toContain("lyre.manager-peer.denied");
      expect(f.ordinary).not.toHaveBeenCalled();
      expect(f.fallback).not.toHaveBeenCalled();
      f.revoke();
      await expect(
        f.sourceProof.prove(
          f.service.issueChallenge(
            {},
            {
              version: 1,
              binding: f.binding,
              operation: "status",
              requestId: "revoked",
              payloadDigest: "b".repeat(64),
            },
          ),
        ),
      ).rejects.toThrow("MANAGER_PEER_REVOKED");
    } finally {
      client.close();
      await f.close();
    }
  });
  it("rejects a changed target pin before any task or Owner admission", async () => {
    const f = await fixture();
    try {
      await expect(f.open(exportPublicKey(generateKeyPair().publicKey))).rejects.toThrow();
      expect(f.ordinary).not.toHaveBeenCalled();
      expect(f.executions()).toBe(0);
    } finally {
      await f.close();
    }
  });
  it("delivers an uncertain native reservation without attempting private task evidence or resending", async () => {
    const f = await fixture(true);
    const channel = await f.open();
    const client = createManagerPeerClient({
      channel,
      binding: f.binding,
      prove: f.sourceProof.prove,
      currentExecution: f.currentExecution,
      assertCurrent() {},
    });
    try {
      const result = await client.request("unknown-once", {
        operation: "acceptSubgraph",
        stepIds: ["write"],
      });
      expect(result.state).toBe("uncertain");
      expect(
        await client.request("unknown-once", { operation: "acceptSubgraph", stepIds: ["write"] }),
      ).toEqual(result);
      expect(f.executions()).toBe(1);
      expect(f.privateEvidence).not.toHaveBeenCalled();
      expect(f.ordinary).not.toHaveBeenCalled();
    } finally {
      client.close();
      await f.close();
    }
  });
});
